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

/**
 * GET /api/direct-chats
 * List all direct chats for the authenticated student
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const [chats, unreadCounts] = await Promise.all([
      DirectChat.find({
        participants: new Types.ObjectId(userId),
      })
        .populate('participants', 'fullName email profileImageUrl bio year currentYear isOnline lastSeen')
        .sort({ lastMessageAt: -1 })
        .lean(),
      DirectChatMessage.aggregate([
        {
          $match: {
            recipientId: new Types.ObjectId(userId),
            isRead: false,
          },
        },
        {
          $group: {
            _id: '$chatId',
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const unreadMap = new Map<string, number>();
    for (const item of unreadCounts) {
      unreadMap.set(item._id.toString(), item.count);
    }

    const chatsWithUnread = chats.map((chat) => ({
      ...chat,
      unreadCount: unreadMap.get(chat._id.toString()) || 0,
    }));

    sendSuccess(res, chatsWithUnread);
  } catch (error) {
    logger.error('GET /direct-chats error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch personal chats');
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

    const recipient = await User.findById(recipientId).lean();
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

    // Find existing direct chat between these two users
    let chat = await DirectChat.findOne({
      participants: { $all: [userObjectId, recipientObjectId], $size: 2 },
    });

    if (!chat) {
      chat = await DirectChat.create({
        participants: [userObjectId, recipientObjectId],
        organizationId: orgId ? new Types.ObjectId(orgId) : undefined,
        lastMessageAt: new Date(),
      });
    }

    const populated = await DirectChat.findById(chat._id)
      .populate('participants', 'fullName email profileImageUrl bio year currentYear isOnline lastSeen')
      .lean();

    sendSuccess(res, populated, 201);
  } catch (error) {
    logger.error('POST /direct-chats error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to initialize personal chat');
  }
});

/**
 * GET /api/direct-chats/:chatId/messages
 * Get message history for a direct chat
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
      sendError(res, 403, 'FORBIDDEN', 'You are not a participant in this chat');
      return;
    }

    // Fetch newest 200 messages then return chronologically so older chats never truncate new messages
    const rawMessages = await DirectChatMessage.find({
      chatId: new Types.ObjectId(chatId),
    })
      .populate('senderId', 'fullName email profileImageUrl')
      .populate('recipientId', 'fullName email profileImageUrl')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    const messages = rawMessages.reverse();

    // Mark unread messages sent to this user as read
    DirectChatMessage.updateMany(
      {
        chatId: new Types.ObjectId(chatId),
        recipientId: new Types.ObjectId(userId),
        isRead: false,
      },
      { isRead: true }
    ).catch(() => { });

    sendSuccess(res, messages);
  } catch (error) {
    logger.error('GET /direct-chats/:chatId/messages error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch messages');
  }
});

/**
 * POST /api/direct-chats/:chatId/messages
 * Send a message in a personal direct chat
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
      sendError(res, 403, 'FORBIDDEN', 'You are not a participant in this chat');
      return;
    }

    const recipientId = chat.participants.find((p) => p.toString() !== userId);
    if (!recipientId) {
      sendError(res, 400, 'NO_RECIPIENT', 'Invalid chat participants');
      return;
    }

    const [recipient, spaceEnabled] = await Promise.all([
      User.findById(recipientId).select('accountStatus organizationId').lean(),
      isGlobalSpaceEnabled(),
    ]);
    if (!recipient || recipient.accountStatus !== AccountStatus.ACTIVE) {
      sendError(res, 404, 'USER_NOT_FOUND', 'Recipient not found or inactive');
      return;
    }
    if (!spaceEnabled && req.user?.organizationId && recipient.organizationId && recipient.organizationId.toString() !== req.user.organizationId.toString()) {
      sendError(res, 403, 'FORBIDDEN', 'Space is disabled — cannot message users outside your organization');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const message = await DirectChatMessage.create({
      chatId: chat._id,
      senderId: userObjectId,
      recipientId,
      content: content.trim(),
    });

    chat.lastMessage = content.trim();
    chat.lastMessageAt = new Date();
    chat.lastSenderId = userObjectId;
    await chat.save();

    const populated = await DirectChatMessage.findById(message._id)
      .populate('senderId', 'fullName email profileImageUrl')
      .populate('recipientId', 'fullName email profileImageUrl')
      .lean();

    // Real-time push via Socket to receiver (and sender's other tabs)
    const io = getIO();
    if (io) {
      const payload = { chatId: chat._id.toString(), message: populated };
      io.to(`user:${recipientId.toString()}`).emit('direct-message:new', payload);
      io.to(`user:${userId}`).emit('direct-message:new', payload);
    }

    sendSuccess(res, populated, 201);
  } catch (error) {
    logger.error('POST /direct-chats/:chatId/messages error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to send direct message');
  }
});

/**
 * PATCH /api/direct-chats/:chatId/read
 * Mark all messages in a personal chat as read for the authenticated user
 */
router.patch('/:chatId/read', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);

    if (!userId || !Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const chat = await DirectChat.findById(chatId).select('participants').lean();
    if (!chat) {
      sendError(res, 404, 'CHAT_NOT_FOUND', 'Personal chat not found');
      return;
    }
    if (!chat.participants.some((p) => p.toString() === userId)) {
      sendError(res, 403, 'FORBIDDEN', 'You are not a participant in this chat');
      return;
    }

    await DirectChatMessage.updateMany(
      {
        chatId: new Types.ObjectId(chatId),
        recipientId: new Types.ObjectId(userId),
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

    sendSuccess(res, { success: true });
  } catch (error) {
    logger.error('PATCH /direct-chats/:chatId/read error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to mark personal chat as read');
  }
});

export default router;

