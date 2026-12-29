import { createHash } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate } from '../middleware/auth';
import { generalRateLimit, messageRateLimit } from '../middleware/rateLimiter';
import { DirectChat } from '../models/DirectChat';
import { DirectChatMessage } from '../models/DirectChatMessage';
import { User } from '../models/User';
import { AccountStatus } from '../types/index';
import { isGlobalSpaceEnabled } from '../services/spaceAccessService';
import { sendSuccess, sendError } from '../utils/response';
import { logger } from '../config/logger';
import { getIO } from '../websocket/socketServer';

const router = Router();
router.use(authenticate);
router.use(generalRateLimit);

function getClearedAt(chat: any, userId: string): Date | null {
  if (!chat?.clearedAtBy) return null;
  const raw =
    chat.clearedAtBy instanceof Map
      ? chat.clearedAtBy.get(userId)
      : chat.clearedAtBy[userId];
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getParticipantId(p: any): string {
  if (!p) return '';
  if (typeof p === 'object') return String(p._id || p.id || '');
  return String(p);
}

/**
 * Derive normalized admin/creator/block state for a personal group chat.
 * Legacy groups without createdBy/admins treat participants[0] as creator/admin.
 */
function getGroupMeta(chat: any): {
  creatorId: string;
  adminIds: string[];
  blockedMemberIds: string[];
  isChatClosed: boolean;
} {
  const firstParticipantId = Array.isArray(chat?.participants) && chat.participants.length > 0
    ? getParticipantId(chat.participants[0])
    : '';
  const creatorId = chat?.createdBy ? chat.createdBy.toString() : firstParticipantId;
  const adminSet = new Set<string>(
    Array.isArray(chat?.admins) ? chat.admins.map((id: any) => id.toString()).filter(Boolean) : []
  );
  if (creatorId) adminSet.add(creatorId);

  const blockedMemberIds = Array.from(
    new Set<string>(
      Array.isArray(chat?.blockedMembers)
        ? chat.blockedMembers.map((id: any) => id.toString()).filter((id: string) => id && id !== creatorId)
        : []
    )
  );

  return {
    creatorId,
    adminIds: Array.from(adminSet),
    blockedMemberIds,
    isChatClosed: Boolean(chat?.isChatClosed),
  };
}

function emitGroupUpdatedToParticipants(chatId: string, participants: any[]): void {
  const io = getIO();
  if (!io) return;
  participants.forEach((p) => {
    const pid = getParticipantId(p);
    if (pid) io.to(`user:${pid}`).emit('direct-chat:updated', { chatId });
  });
}

/**
 * GET /api/direct-chats
 * List all direct chats (1-on-1 & personal friend groups) for the authenticated student
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const me = await User.findById(userId).select('blockedUsers blockedGroups').lean();
    const myBlockedSet = new Set((me?.blockedUsers ?? []).map((id: any) => id.toString()));
    const myBlockedGroupIds = (me?.blockedGroups ?? [])
      .map((id: any) => (id && Types.ObjectId.isValid(id.toString()) ? new Types.ObjectId(id.toString()) : null))
      .filter((id: Types.ObjectId | null): id is Types.ObjectId => Boolean(id));
    const myBlockedGroupSet = new Set(myBlockedGroupIds.map((id) => id.toString()));

    const chats = await DirectChat.find({
      $or: [
        { participants: userObjectId },
        ...(myBlockedGroupIds.length > 0 ? [{ _id: { $in: myBlockedGroupIds }, isGroup: true }] : []),
      ],
    })
      .populate('participants', 'fullName email profileImageUrl bio year currentYear isOnline lastSeen blockedUsers')
      .sort({ lastMessageAt: -1 })
      .lean();

    const chatsWithMeta = await Promise.all(
      chats.map(async (chat: any) => {
        const isGroup = Boolean(chat.isGroup);
        const isMember = (chat.participants || []).some((p: any) => {
          const pid = p && typeof p === 'object' ? String(p._id || p.id || '') : String(p || '');
          return pid === userId;
        });
        const isBlockedGroup = isGroup && !isMember && myBlockedGroupSet.has(chat._id.toString());

        // Blocked group stays visible in Personal Chats (like blocked user) without leaking post-block messages or member list
        if (isBlockedGroup) {
          return {
            _id: chat._id,
            organizationId: chat.organizationId,
            isGroup: true,
            name: chat.name || 'Friend Group',
            participants: [],
            admins: [],
            blockedMembers: [],
            isChatClosed: false,
            memberCount: Array.isArray(chat.participants) ? chat.participants.length : 0,
            lastMessage: undefined,
            lastMessageAt: chat.lastMessageAt,
            isMuted: false,
            blockedByMe: false,
            blockedMe: false,
            isBlockedGroup: true,
            unreadCount: 0,
            createdAt: chat.createdAt,
            updatedAt: chat.updatedAt,
          };
        }

        const clearedAt = getClearedAt(chat, userId);
        const isMuted = Array.isArray(chat.mutedBy)
          ? chat.mutedBy.some((id: any) => id.toString() === userId)
          : false;

        // Unread count respects clearedAt
        const unreadFilter: Record<string, unknown> = isGroup
          ? {
              chatId: chat._id,
              senderId: { $ne: userObjectId },
              readBy: { $ne: userObjectId },
            }
          : {
              chatId: chat._id,
              recipientId: userObjectId,
              isRead: false,
            };
        if (clearedAt) {
          unreadFilter.createdAt = { $gt: clearedAt };
        }
        const unreadCount = await DirectChatMessage.countDocuments(unreadFilter);

        // Compute block flags for 1-on-1 chats and strip blockedUsers before sending to client
        let blockedByMe = false;
        let blockedMe = false;
        const sanitizedParticipants = (chat.participants || []).map((p: any) => {
          if (!p || typeof p !== 'object') return p;
          const pid = String(p._id || p.id || '');
          if (!isGroup && pid && pid !== userId) {
            blockedByMe = myBlockedSet.has(pid);
            blockedMe = Array.isArray(p.blockedUsers)
              ? p.blockedUsers.some((bid: any) => bid.toString() === userId)
              : false;
          }
          const { blockedUsers: _strip, ...rest } = p;
          return rest;
        });

        // Hide lastMessage preview if cleared after the last message
        const hidePreview =
          clearedAt && chat.lastMessageAt
            ? new Date(chat.lastMessageAt).getTime() <= clearedAt.getTime()
            : Boolean(clearedAt && !chat.lastMessageAt);

        const groupMeta = isGroup ? getGroupMeta(chat) : null;

        return {
          ...chat,
          participants: sanitizedParticipants,
          lastMessage: hidePreview ? undefined : chat.lastMessage,
          isGroup,
          ...(groupMeta
            ? {
                createdBy: groupMeta.creatorId || chat.createdBy,
                admins: groupMeta.adminIds,
                blockedMembers: groupMeta.blockedMemberIds,
                isChatClosed: groupMeta.isChatClosed,
                isCreator: groupMeta.creatorId === userId,
                isAdmin: groupMeta.adminIds.includes(userId),
                isBlockedInGroup: groupMeta.blockedMemberIds.includes(userId),
              }
            : {}),
          isMuted,
          blockedByMe,
          blockedMe,
          unreadCount,
          clearedAt: clearedAt ? clearedAt.toISOString() : undefined,
        };
      })
    );

    sendSuccess(res, chatsWithMeta);
  } catch (error) {
    logger.error('GET /direct-chats error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch personal chats');
  }
});

/**
 * POST /api/direct-chats/group
 * Create a WhatsApp-style friend group inside Personal Chats.
 * Body: { name: string, memberIds: string[] }
 */
router.post('/group', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;
    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const { name, memberIds } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      sendError(res, 400, 'INVALID_NAME', 'Group name is required');
      return;
    }
    const cleanName = name.trim();
    if (cleanName.length > 60) {
      sendError(res, 400, 'NAME_TOO_LONG', 'Group name cannot exceed 60 characters');
      return;
    }

    if (!Array.isArray(memberIds)) {
      sendError(res, 400, 'INVALID_MEMBERS', 'Select at least 1 friend to create a group');
      return;
    }

    const uniqueMemberIds = Array.from(
      new Set(
        memberIds
          .filter((id) => typeof id === 'string' && Types.ObjectId.isValid(id) && id !== userId)
      )
    );
    if (uniqueMemberIds.length === 0) {
      sendError(res, 400, 'INVALID_MEMBERS', 'Select at least 1 valid friend to create a group');
      return;
    }
    if (uniqueMemberIds.length > 50) {
      sendError(res, 400, 'TOO_MANY_MEMBERS', 'A group cannot exceed 50 invited members');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const memberObjectIds = uniqueMemberIds.map((id) => new Types.ObjectId(id));

    const [me, candidates, spaceEnabled] = await Promise.all([
      User.findById(userId).select('blockedUsers').lean(),
      User.find({ _id: { $in: memberObjectIds }, accountStatus: AccountStatus.ACTIVE })
        .select('_id organizationId blockedUsers')
        .lean(),
      isGlobalSpaceEnabled(),
    ]);

    const myBlocked = new Set((me?.blockedUsers ?? []).map((id: any) => id.toString()));
    const validCandidates = candidates.filter((c: any) => {
      const cid = c._id.toString();
      if (myBlocked.has(cid)) return false;
      const blockedMe = (c.blockedUsers ?? []).some((id: any) => id.toString() === userId);
      if (blockedMe) return false;
      if (!spaceEnabled && orgId && c.organizationId && c.organizationId.toString() !== orgId.toString()) {
        return false;
      }
      return true;
    });

    if (validCandidates.length === 0) {
      sendError(res, 400, 'NO_VALID_MEMBERS', 'No eligible friends found to add to this group');
      return;
    }

    const participantIds = [userObjectId, ...validCandidates.map((c: any) => c._id)];
    const chat = await DirectChat.create({
      isGroup: true,
      name: cleanName,
      createdBy: userObjectId,
      admins: [userObjectId],
      isChatClosed: false,
      blockedMembers: [],
      participants: participantIds,
      organizationId: orgId ? new Types.ObjectId(orgId) : undefined,
      lastMessageAt: new Date(),
    });

    const populated = await DirectChat.findById(chat._id)
      .populate('participants', 'fullName email profileImageUrl bio year currentYear isOnline lastSeen')
      .lean();

    const responseChat = {
      ...populated,
      isGroup: true,
      createdBy: userId,
      admins: [userId],
      blockedMembers: [],
      isChatClosed: false,
      isMuted: false,
      blockedByMe: false,
      blockedMe: false,
      unreadCount: 0,
    };

    const io = getIO();
    if (io) {
      participantIds.forEach((pid) => {
        io.to(`user:${pid.toString()}`).emit('direct-chat:created', { chat: responseChat });
      });
    }

    sendSuccess(res, responseChat, 201);
  } catch (error) {
    logger.error('POST /direct-chats/group error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to create group');
  }
});

/**
 * POST /api/direct-chats
 * Get or create a 1-on-1 personal chat with another student
 * Body: { recipientId: string }
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;
    const { recipientId } = req.body;

    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    if (!recipientId || !Types.ObjectId.isValid(String(recipientId))) {
      sendError(res, 400, 'INVALID_RECIPIENT', 'Valid recipientId is required');
      return;
    }

    if (String(recipientId) === String(userId)) {
      sendError(res, 400, 'SELF_CHAT', 'Cannot start a personal chat with yourself');
      return;
    }

    const [me, recipient] = await Promise.all([
      User.findById(userId).select('blockedUsers').lean(),
      User.findById(recipientId).select('accountStatus organizationId blockedUsers').lean(),
    ]);
    if (!recipient || recipient.accountStatus !== AccountStatus.ACTIVE) {
      sendError(res, 404, 'USER_NOT_FOUND', 'Recipient not found or inactive');
      return;
    }

    // Check org boundary — bypassed when Space is globally enabled
    const hasSpaceAccess = await isGlobalSpaceEnabled();

    if (!hasSpaceAccess && orgId && recipient.organizationId && recipient.organizationId.toString() !== orgId.toString()) {
      sendError(res, 403, 'FORBIDDEN', 'Cannot message users outside your organization');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const recipientObjectId = new Types.ObjectId(recipientId);

    // Find existing 1-on-1 direct chat between these two users
    let chat = await DirectChat.findOne({
      isGroup: { $ne: true },
      participants: { $all: [userObjectId, recipientObjectId], $size: 2 },
    });

    const blockedByMe = (me?.blockedUsers ?? []).some((id: any) => id.toString() === String(recipientId));
    const blockedMe = (recipient.blockedUsers ?? []).some((id: any) => id.toString() === String(userId));

    if (!chat) {
      if (blockedByMe || blockedMe) {
        sendError(res, 403, 'USER_BLOCKED', blockedByMe ? 'Unblock this user to start a chat' : "You can't message this user");
        return;
      }
      chat = await DirectChat.create({
        isGroup: false,
        participants: [userObjectId, recipientObjectId],
        organizationId: orgId ? new Types.ObjectId(orgId) : undefined,
        lastMessageAt: new Date(),
      });
    }

    const populated = await DirectChat.findById(chat._id)
      .populate('participants', 'fullName email profileImageUrl bio year currentYear isOnline lastSeen')
      .lean();

    sendSuccess(res, { ...populated, isGroup: false, blockedByMe, blockedMe }, 201);
  } catch (error) {
    logger.error('POST /direct-chats error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to initialize personal chat');
  }
});

/**
 * GET /api/direct-chats/:chatId/messages
 * Get message history for a direct chat (respects per-user clearedAt)
 */
router.get('/:chatId/messages', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);

    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    if (!Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid chat ID');
      return;
    }

    const chat = await DirectChat.findById(chatId).lean();
    if (!chat) {
      sendError(res, 404, 'CHAT_NOT_FOUND', 'Personal chat not found');
      return;
    }

    const isParticipant = chat.participants.some((p) => p.toString() === userId);
    if (!isParticipant) {
      if (chat.isGroup) {
        const me = await User.findById(userId).select('blockedGroups').lean();
        const isBlockedGroup = (me?.blockedGroups ?? []).some((gid: any) => gid.toString() === chatId);
        if (isBlockedGroup) {
          sendSuccess(res, []);
          return;
        }
      }
      sendError(res, 403, 'FORBIDDEN', 'You are not a participant in this chat');
      return;
    }

    const clearedAt = getClearedAt(chat, userId);
    const filter: Record<string, unknown> = { chatId: new Types.ObjectId(chatId) };
    if (clearedAt) {
      filter.createdAt = { $gt: clearedAt };
    }

    // Fetch newest 200 messages then return chronologically so older chats never truncate new messages
    const rawMessages = await DirectChatMessage.find(filter)
      .populate('senderId', 'fullName email profileImageUrl')
      .populate('recipientId', 'fullName email profileImageUrl')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    const messages = rawMessages.reverse();

    const userObjectId = new Types.ObjectId(userId);
    if (chat.isGroup) {
      DirectChatMessage.updateMany(
        { chatId: new Types.ObjectId(chatId), senderId: { $ne: userObjectId }, readBy: { $ne: userObjectId } },
        { $addToSet: { readBy: userObjectId } }
      ).catch(() => {});
    } else {
      DirectChatMessage.updateMany(
        {
          chatId: new Types.ObjectId(chatId),
          recipientId: userObjectId,
          isRead: false,
        },
        { isRead: true }
      ).catch(() => {});
    }

    sendSuccess(res, messages);
  } catch (error) {
    logger.error('GET /direct-chats/:chatId/messages error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch messages');
  }
});

/**
 * POST /api/direct-chats/:chatId/messages
 * Send a message in a 1-on-1 or personal group chat (enforces block lists on 1-on-1)
 */
router.post('/:chatId/messages', messageRateLimit, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    const { content } = req.body;

    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    if (!Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid chat ID');
      return;
    }

    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      sendError(res, 400, 'INVALID_CONTENT', 'Message content is required');
      return;
    }

    if (content.trim().length > 2000) {
      sendError(res, 400, 'CONTENT_TOO_LONG', 'Message content cannot exceed 2000 characters');
      return;
    }

    const chat = await DirectChat.findById(chatId);
    if (!chat) {
      sendError(res, 404, 'CHAT_NOT_FOUND', 'Personal chat not found');
      return;
    }

    const isParticipant = chat.participants.some((p) => p.toString() === userId);
    if (!isParticipant) {
      if (chat.isGroup) {
        const me = await User.findById(userId).select('blockedGroups').lean();
        const isBlockedGroup = (me?.blockedGroups ?? []).some((gid: any) => gid.toString() === chatId);
        if (isBlockedGroup) {
          sendSuccess(res, []);
          return;
        }
      }
      sendError(res, 403, 'FORBIDDEN', 'You are not a participant in this chat');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const trimmed = content.trim();

    let recipientId: Types.ObjectId | undefined;
    if (chat.isGroup) {
      const groupMeta = getGroupMeta(chat);
      const isAdmin = groupMeta.adminIds.includes(userId);
      const isBlockedInGroup = groupMeta.blockedMemberIds.includes(userId);

      if (isBlockedInGroup) {
        sendError(res, 403, 'GROUP_MEMBER_BLOCKED', 'You were blocked from sending messages in this group by an admin.');
        return;
      }
      if (groupMeta.isChatClosed && !isAdmin) {
        sendError(res, 403, 'CHAT_CLOSED', 'Only admins can send messages in this group.');
        return;
      }

    } else {
      recipientId = chat.participants.find((p) => p.toString() !== userId);
      if (!recipientId) {
        sendError(res, 400, 'NO_RECIPIENT', 'Invalid chat participants');
        return;
      }

      const [me, recipient, spaceEnabled] = await Promise.all([
        User.findById(userId).select('blockedUsers').lean(),
        User.findById(recipientId).select('accountStatus organizationId blockedUsers').lean(),
        isGlobalSpaceEnabled(),
      ]);
      if (!recipient || recipient.accountStatus !== AccountStatus.ACTIVE) {
        sendError(res, 404, 'USER_NOT_FOUND', 'Recipient not found or inactive');
        return;
      }

      const blockedByMe = (me?.blockedUsers ?? []).some((id: any) => id.toString() === String(recipientId));
      const blockedMe = (recipient.blockedUsers ?? []).some((id: any) => id.toString() === userId);
      if (blockedByMe) {
        sendError(res, 403, 'USER_BLOCKED', 'You blocked this user. Unblock them in Settings to send messages.');
        return;
      }
      if (blockedMe) {
        sendError(res, 403, 'USER_BLOCKED', "You can't send messages to this user.");
        return;
      }

      if (!spaceEnabled && req.user?.organizationId && recipient.organizationId && recipient.organizationId.toString() !== req.user.organizationId.toString()) {
        sendError(res, 403, 'FORBIDDEN', 'Space is disabled — cannot message users outside your organization');
        return;
      }

    }

    const { clientMessageId } = req.body;
    if (clientMessageId !== undefined && (typeof clientMessageId !== 'string' ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(clientMessageId))) {
      sendError(res, 400, 'INVALID_ID', 'Invalid client message ID');
      return;
    }
    // Scope retries to the authenticated sender and conversation. MongoDB's
    // built-in unique _id index arbitrates concurrent attempts.
    const messageId = clientMessageId
      ? new Types.ObjectId(createHash('sha256')
          .update([userId, chatId.toLowerCase(), clientMessageId].join(':'))
          .digest('hex').slice(0, 24))
      : new Types.ObjectId();
    const message = await DirectChatMessage.findOneAndUpdate(
      { _id: messageId },
      { $setOnInsert: {
        clientMessageId,
        chatId: chat._id,
        senderId: userObjectId,
        ...(chat.isGroup ? { readBy: [userObjectId] } : { recipientId }),
        content: trimmed,
      } },
      { new: true, upsert: true, runValidators: true }
    );
    if (!message || message.content !== trimmed || String(message.senderId) !== userId ||
        String(message.chatId) !== chatId.toLowerCase()) {
      sendError(res, 409, 'MESSAGE_CONFLICT', 'Message ID already used');
      return;
    }

    // A late retry must not overwrite a newer conversation preview.
    await DirectChat.updateOne({
      _id: chat._id,
      $or: [{ lastMessageAt: null }, { lastMessageAt: { $lte: message.createdAt } }],
    }, { $set: {
      lastMessage: message.content, lastMessageAt: message.createdAt, lastSenderId: userObjectId,
    } });

    const populated = await message
      .populate([{ path: 'senderId', select: 'fullName email profileImageUrl' },
        { path: 'recipientId', select: 'fullName email profileImageUrl' }]);

    const io = getIO();
    if (io) {
      const payload = { chatId: chat._id.toString(), message: populated };
      for (const pid of chat.participants) {
        io.to(`user:${pid.toString()}`).emit('direct-message:new', payload);
      }
    }

    sendSuccess(res, populated, 201);
  } catch (error) {
    logger.error('POST /direct-chats/:chatId/messages error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to send direct message');
  }
});

/**
 * PATCH /api/direct-chats/:chatId/read
 * Mark all messages in a personal chat (or group) as read for the authenticated user
 */
router.patch('/:chatId/read', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);

    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const chat = await DirectChat.findById(chatId).select('participants isGroup').lean();
    if (!chat) {
      sendError(res, 404, 'CHAT_NOT_FOUND', 'Personal chat not found');
      return;
    }
    if (!chat.participants.some((p) => p.toString() === userId)) {
      sendError(res, 403, 'FORBIDDEN', 'You are not a participant in this chat');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    if (chat.isGroup) {
      await DirectChatMessage.updateMany(
        { chatId: new Types.ObjectId(chatId), senderId: { $ne: userObjectId }, readBy: { $ne: userObjectId } },
        { $addToSet: { readBy: userObjectId } }
      );
    } else {
      await DirectChatMessage.updateMany(
        {
          chatId: new Types.ObjectId(chatId),
          recipientId: userObjectId,
          isRead: false,
        },
        { isRead: true }
      );

      const otherParticipant = chat.participants.find((p) => p.toString() !== userId);
      if (otherParticipant) {
        getIO()?.to(`user:${otherParticipant.toString()}`).emit('direct:read', {
          chatId,
          readerId: userId,
        });
      }
    }

    sendSuccess(res, { success: true });
  } catch (error) {
    logger.error('PATCH /direct-chats/:chatId/read error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to mark personal chat as read');
  }
});

/**
 * PATCH /api/direct-chats/:chatId/mute
 * Mute or unmute notifications for this chat for the authenticated user only.
 * Body: { muted: boolean }
 */
router.patch('/:chatId/mute', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }
    if (typeof req.body?.muted !== 'boolean') {
      sendError(res, 400, 'INVALID_BODY', 'muted (boolean) is required');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const updateOp = req.body.muted
      ? { $addToSet: { mutedBy: userObjectId } }
      : { $pull: { mutedBy: userObjectId } };

    const chat = await DirectChat.findOneAndUpdate(
      { _id: new Types.ObjectId(chatId), participants: userObjectId },
      updateOp,
      { new: true }
    ).select('mutedBy').lean();

    if (!chat) {
      sendError(res, 404, 'CHAT_NOT_FOUND', 'Personal chat not found');
      return;
    }

    sendSuccess(res, { chatId, isMuted: req.body.muted });
  } catch (error) {
    logger.error('PATCH /direct-chats/:chatId/mute error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update mute setting');
  }
});

/**
 * POST /api/direct-chats/:chatId/clear
 * Non-destructively clears chat messages for the authenticated user only.
 */
router.post('/:chatId/clear', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const clearedAt = new Date();

    const chat = await DirectChat.findOneAndUpdate(
      { _id: new Types.ObjectId(chatId), participants: userObjectId },
      { $set: { [`clearedAtBy.${userId}`]: clearedAt } },
      { new: true }
    ).select('isGroup').lean();

    if (!chat) {
      sendError(res, 404, 'CHAT_NOT_FOUND', 'Personal chat not found');
      return;
    }

    if (chat.isGroup) {
      await DirectChatMessage.updateMany(
        { chatId: new Types.ObjectId(chatId), senderId: { $ne: userObjectId }, readBy: { $ne: userObjectId } },
        { $addToSet: { readBy: userObjectId } }
      ).catch(() => {});
    } else {
      await DirectChatMessage.updateMany(
        { chatId: new Types.ObjectId(chatId), recipientId: userObjectId, isRead: false },
        { isRead: true }
      ).catch(() => {});
    }

    sendSuccess(res, { chatId, clearedAt: clearedAt.toISOString() });
  } catch (error) {
    logger.error('POST /direct-chats/:chatId/clear error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to clear chat');
  }
});

/**
 * POST /api/direct-chats/:chatId/members
 * Any current member of a personal friend group can add people from their own contacts.
 * Respects account status, org boundary (when Space is disabled), user blocks, and group blocks.
 * Body: { memberIds: string[] }
 */
router.post('/:chatId/members', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;
    const chatId = String(req.params['chatId']);
    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const { memberIds } = req.body ?? {};
    if (!Array.isArray(memberIds) || memberIds.length === 0) {
      sendError(res, 400, 'INVALID_MEMBERS', 'Select at least 1 contact to add');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const chatObjectId = new Types.ObjectId(chatId);

    const chat = await DirectChat.findOne({
      _id: chatObjectId,
      isGroup: true,
      participants: userObjectId,
    });
    if (!chat) {
      sendError(res, 404, 'GROUP_NOT_FOUND', 'Group not found or you are not a member');
      return;
    }

    const callerMeta = getGroupMeta(chat);
    if (callerMeta.blockedMemberIds.includes(userId)) {
      sendError(res, 403, 'GROUP_MEMBER_BLOCKED', 'You cannot add members while blocked in this group.');
      return;
    }

    const existingSet = new Set(chat.participants.map((p) => p.toString()));
    const maxTotal = 51;
    const remainingSlots = maxTotal - existingSet.size;
    if (remainingSlots <= 0) {
      sendError(res, 400, 'GROUP_FULL', 'This group has reached the maximum of 51 members');
      return;
    }

    const uniqueRequested = Array.from(
      new Set(
        memberIds.filter(
          (id) => typeof id === 'string' && Types.ObjectId.isValid(id) && !existingSet.has(id)
        )
      )
    );
    if (uniqueRequested.length === 0) {
      sendError(res, 400, 'NO_NEW_MEMBERS', 'Selected user(s) are already in this group');
      return;
    }

    const requestedObjectIds = uniqueRequested.slice(0, remainingSlots).map((id) => new Types.ObjectId(id));

    const [me, candidates, spaceEnabled] = await Promise.all([
      User.findById(userId).select('blockedUsers').lean(),
      User.find({ _id: { $in: requestedObjectIds }, accountStatus: AccountStatus.ACTIVE })
        .select('_id organizationId blockedUsers blockedGroups')
        .lean(),
      isGlobalSpaceEnabled(),
    ]);

    const myBlocked = new Set((me?.blockedUsers ?? []).map((id: any) => id.toString()));
    let skippedBlockedGroupCount = 0;

    const validCandidates = candidates.filter((c: any) => {
      const cid = c._id.toString();
      if (myBlocked.has(cid)) return false;
      const blockedMe = (c.blockedUsers ?? []).some((id: any) => id.toString() === userId);
      if (blockedMe) return false;
      const blockedThisGroup = (c.blockedGroups ?? []).some((gid: any) => gid.toString() === chatId);
      if (blockedThisGroup) {
        skippedBlockedGroupCount += 1;
        return false;
      }
      if (!spaceEnabled && orgId && c.organizationId && c.organizationId.toString() !== orgId.toString()) {
        return false;
      }
      return true;
    });

    const skippedCount = uniqueRequested.length - validCandidates.length;

    if (validCandidates.length === 0) {
      const msg =
        skippedBlockedGroupCount > 0
          ? 'Could not add selected user(s) because they have blocked this group.'
          : 'No eligible contacts could be added to this group.';
      sendError(res, 400, 'CANNOT_ADD_MEMBERS', msg);
      return;
    }

    const addedIds = validCandidates.map((c: any) => c._id);
    const prevParticipantIds = chat.participants.map((p) => p.toString());

    await DirectChat.updateOne(
      { _id: chatObjectId },
      { $addToSet: { participants: { $each: addedIds } } }
    );

    const populated = await DirectChat.findById(chatObjectId)
      .populate('participants', 'fullName email profileImageUrl bio year currentYear isOnline lastSeen')
      .lean();

    const updatedMeta = getGroupMeta(populated);
    const responseChat = {
      ...populated,
      isGroup: true,
      createdBy: updatedMeta.creatorId,
      admins: updatedMeta.adminIds,
      blockedMembers: updatedMeta.blockedMemberIds,
      isChatClosed: updatedMeta.isChatClosed,
      isMuted: false,
      blockedByMe: false,
      blockedMe: false,
      unreadCount: 0,
    };

    const io = getIO();
    if (io) {
      addedIds.forEach((pid: Types.ObjectId) => {
        io.to(`user:${pid.toString()}`).emit('direct-chat:created', { chat: responseChat });
      });
      prevParticipantIds.forEach((pid) => {
        io.to(`user:${pid}`).emit('direct-chat:updated', { chatId });
      });
    }

    sendSuccess(res, {
      chat: responseChat,
      addedCount: validCandidates.length,
      skippedCount,
      skippedBlockedGroupCount,
    });
  } catch (error) {
    logger.error('POST /direct-chats/:chatId/members error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to add members');
  }
});

/**
 * POST /api/direct-chats/:chatId/leave
 * Leave a personal friend group. Another member can add you back later unless you blocked the group.
 */
router.post('/:chatId/leave', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const chatObjectId = new Types.ObjectId(chatId);

    const updated = await DirectChat.findOneAndUpdate(
      { _id: chatObjectId, isGroup: true, participants: userObjectId },
      { $pull: { participants: userObjectId, mutedBy: userObjectId, admins: userObjectId } },
      { new: true }
    ).select('participants').lean();

    if (!updated) {
      sendError(res, 404, 'GROUP_NOT_FOUND', 'Group not found or you are not a member');
      return;
    }

    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit('direct-chat:removed', { chatId });
      (updated.participants || []).forEach((pid: any) => {
        io.to(`user:${pid.toString()}`).emit('direct-chat:updated', { chatId });
      });
    }

    sendSuccess(res, { chatId, left: true });
  } catch (error) {
    logger.error('POST /direct-chats/:chatId/leave error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to leave group');
  }
});

/**
 * POST /api/direct-chats/:chatId/block
 * Block a personal friend group: removes you from the group and prevents anyone from adding you back
 * until you unblock the group from Settings → Blocked Groups.
 */
router.post('/:chatId/block', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const chatObjectId = new Types.ObjectId(chatId);

    const [me, chat] = await Promise.all([
      User.findById(userId).select('blockedGroups').lean(),
      DirectChat.findOne({ _id: chatObjectId, isGroup: true }).select('participants').lean(),
    ]);
    if (!chat) {
      sendError(res, 404, 'GROUP_NOT_FOUND', 'Group not found');
      return;
    }

    const isMember = chat.participants.some((p) => p.toString() === userId);
    const alreadyBlocked = (me?.blockedGroups ?? []).some((gid: any) => gid.toString() === chatId);
    if (!isMember && !alreadyBlocked) {
      sendError(res, 403, 'FORBIDDEN', 'You are not a member of this group');
      return;
    }

    const remainingIds = chat.participants
      .map((p) => p.toString())
      .filter((pid) => pid !== userId);

    await Promise.all([
      DirectChat.updateOne(
        { _id: chatObjectId },
        { $pull: { participants: userObjectId, mutedBy: userObjectId, admins: userObjectId } }
      ),
      User.updateOne(
        { _id: userObjectId },
        { $addToSet: { blockedGroups: chatObjectId } }
      ),
    ]);

    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit('direct-chat:updated', { chatId });
      io.to(`user:${userId}`).emit('direct:blocked-groups-updated', { chatId, blocked: true });
      remainingIds.forEach((pid) => {
        io.to(`user:${pid}`).emit('direct-chat:updated', { chatId });
      });
    }

    sendSuccess(res, { chatId, blocked: true });
  } catch (error) {
    logger.error('POST /direct-chats/:chatId/block error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to block group');
  }
});

/**
 * PATCH /api/direct-chats/:chatId/admins/:targetUserId
 * Promote or demote a member as group admin.
 * Any admin can promote/demote other members, except NO ONE can remove admin from the group creator.
 * Body: { isAdmin: boolean }
 */
router.patch('/:chatId/admins/:targetUserId', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    const targetUserId = String(req.params['targetUserId']);
    if (!userId || !Types.ObjectId.isValid(chatId) || !Types.ObjectId.isValid(targetUserId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }
    if (typeof req.body?.isAdmin !== 'boolean') {
      sendError(res, 400, 'INVALID_BODY', 'isAdmin (boolean) is required');
      return;
    }

    const chatObjectId = new Types.ObjectId(chatId);
    const targetObjectId = new Types.ObjectId(targetUserId);

    const chat = await DirectChat.findOne({ _id: chatObjectId, isGroup: true }).lean();
    if (!chat) {
      sendError(res, 404, 'GROUP_NOT_FOUND', 'Group not found');
      return;
    }

    const isCallerMember = chat.participants.some((p) => p.toString() === userId);
    const meta = getGroupMeta(chat);
    if (!isCallerMember || !meta.adminIds.includes(userId)) {
      sendError(res, 403, 'FORBIDDEN', 'Only group admins can manage admins');
      return;
    }

    const isTargetMember = chat.participants.some((p) => p.toString() === targetUserId);
    if (!isTargetMember) {
      sendError(res, 404, 'MEMBER_NOT_FOUND', 'User is not a member of this group');
      return;
    }

    if (!req.body.isAdmin && targetUserId === meta.creatorId) {
      sendError(res, 403, 'CANNOT_UNADMIN_CREATOR', 'The group creator cannot be removed as admin');
      return;
    }

    if (req.body.isAdmin && meta.blockedMemberIds.includes(targetUserId)) {
      sendError(res, 400, 'MEMBER_BLOCKED', 'Unblock this user in the group before making them an admin');
      return;
    }

    const updated = await DirectChat.findOneAndUpdate(
      { _id: chatObjectId },
      req.body.isAdmin
        ? { $addToSet: { admins: targetObjectId } }
        : { $pull: { admins: targetObjectId } },
      { new: true }
    ).lean();

    const updatedMeta = getGroupMeta(updated);
    emitGroupUpdatedToParticipants(chatId, updated?.participants || []);

    sendSuccess(res, {
      chatId,
      targetUserId,
      isAdmin: updatedMeta.adminIds.includes(targetUserId),
      admins: updatedMeta.adminIds,
    });
  } catch (error) {
    logger.error('PATCH /direct-chats/:chatId/admins/:targetUserId error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update admin status');
  }
});

/**
 * PATCH /api/direct-chats/:chatId/chat-lock
 * Close or open the group chat box (when closed, only admins can send messages).
 * Body: { isChatClosed: boolean }
 */
router.patch('/:chatId/chat-lock', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }
    if (typeof req.body?.isChatClosed !== 'boolean') {
      sendError(res, 400, 'INVALID_BODY', 'isChatClosed (boolean) is required');
      return;
    }

    const chatObjectId = new Types.ObjectId(chatId);
    const chat = await DirectChat.findOne({ _id: chatObjectId, isGroup: true }).lean();
    if (!chat) {
      sendError(res, 404, 'GROUP_NOT_FOUND', 'Group not found');
      return;
    }

    const isCallerMember = chat.participants.some((p) => p.toString() === userId);
    const meta = getGroupMeta(chat);
    if (!isCallerMember || !meta.adminIds.includes(userId)) {
      sendError(res, 403, 'FORBIDDEN', 'Only group admins can close or open group chat');
      return;
    }

    const updated = await DirectChat.findOneAndUpdate(
      { _id: chatObjectId },
      { $set: { isChatClosed: req.body.isChatClosed } },
      { new: true }
    ).lean();

    emitGroupUpdatedToParticipants(chatId, updated?.participants || []);

    sendSuccess(res, { chatId, isChatClosed: Boolean(updated?.isChatClosed) });
  } catch (error) {
    logger.error('PATCH /direct-chats/:chatId/chat-lock error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update group chat lock');
  }
});

/**
 * POST /api/direct-chats/:chatId/members/:targetUserId/block
 * Block a member inside THIS group only (1-on-1 personal chats remain unaffected).
 * Removes admin status if they had it. Group creator cannot be blocked.
 */
router.post('/:chatId/members/:targetUserId/block', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    const targetUserId = String(req.params['targetUserId']);
    if (!userId || !Types.ObjectId.isValid(chatId) || !Types.ObjectId.isValid(targetUserId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const chatObjectId = new Types.ObjectId(chatId);
    const targetObjectId = new Types.ObjectId(targetUserId);

    const chat = await DirectChat.findOne({ _id: chatObjectId, isGroup: true }).lean();
    if (!chat) {
      sendError(res, 404, 'GROUP_NOT_FOUND', 'Group not found');
      return;
    }

    const isCallerMember = chat.participants.some((p) => p.toString() === userId);
    const meta = getGroupMeta(chat);
    if (!isCallerMember || !meta.adminIds.includes(userId)) {
      sendError(res, 403, 'FORBIDDEN', 'Only group admins can block members in this group');
      return;
    }

    const isTargetMember = chat.participants.some((p) => p.toString() === targetUserId);
    if (!isTargetMember) {
      sendError(res, 404, 'MEMBER_NOT_FOUND', 'User is not a member of this group');
      return;
    }

    if (targetUserId === meta.creatorId) {
      sendError(res, 403, 'CANNOT_BLOCK_CREATOR', 'The group creator cannot be blocked from the group');
      return;
    }
    if (targetUserId === userId) {
      sendError(res, 400, 'SELF_BLOCK', 'You cannot block yourself from the group');
      return;
    }

    const updated = await DirectChat.findOneAndUpdate(
      { _id: chatObjectId },
      {
        $addToSet: { blockedMembers: targetObjectId },
        $pull: { admins: targetObjectId },
      },
      { new: true }
    ).lean();

    const updatedMeta = getGroupMeta(updated);
    emitGroupUpdatedToParticipants(chatId, updated?.participants || []);

    sendSuccess(res, {
      chatId,
      targetUserId,
      blocked: true,
      admins: updatedMeta.adminIds,
      blockedMembers: updatedMeta.blockedMemberIds,
    });
  } catch (error) {
    logger.error('POST /direct-chats/:chatId/members/:targetUserId/block error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to block member in group');
  }
});

/**
 * DELETE /api/direct-chats/:chatId/members/:targetUserId/block
 * Unblock a member inside THIS group only. ANY group admin can unblock.
 */
router.delete('/:chatId/members/:targetUserId/block', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    const targetUserId = String(req.params['targetUserId']);
    if (!userId || !Types.ObjectId.isValid(chatId) || !Types.ObjectId.isValid(targetUserId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const chatObjectId = new Types.ObjectId(chatId);
    const targetObjectId = new Types.ObjectId(targetUserId);

    const chat = await DirectChat.findOne({ _id: chatObjectId, isGroup: true }).lean();
    if (!chat) {
      sendError(res, 404, 'GROUP_NOT_FOUND', 'Group not found');
      return;
    }

    const isCallerMember = chat.participants.some((p) => p.toString() === userId);
    const meta = getGroupMeta(chat);
    if (!isCallerMember || !meta.adminIds.includes(userId)) {
      sendError(res, 403, 'FORBIDDEN', 'Only group admins can unblock members in this group');
      return;
    }

    const updated = await DirectChat.findOneAndUpdate(
      { _id: chatObjectId },
      { $pull: { blockedMembers: targetObjectId } },
      { new: true }
    ).lean();

    const updatedMeta = getGroupMeta(updated);
    emitGroupUpdatedToParticipants(chatId, updated?.participants || []);

    sendSuccess(res, {
      chatId,
      targetUserId,
      blocked: false,
      blockedMembers: updatedMeta.blockedMemberIds,
    });
  } catch (error) {
    logger.error('DELETE /direct-chats/:chatId/members/:targetUserId/block error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to unblock member in group');
  }
});

export default router;

