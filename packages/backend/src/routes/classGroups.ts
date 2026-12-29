import { createHash } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate } from '../middleware/auth';
import { generalRateLimit, messageRateLimit } from '../middleware/rateLimiter';
import { ClassGroup } from '../models/ClassGroup';
import { ClassGroupMessage } from '../models/ClassGroupMessage';
import { ClassGroupRead } from '../models/ClassGroupRead';
import { getStudentGroups, isGroupMember, getGroupMembers } from '../services/groupService';
import { sendSuccess, sendError } from '../utils/response';
import { logger } from '../config/logger';
import { getIO } from '../websocket/socketServer';

const router = Router();
router.use(authenticate);
router.use(generalRateLimit);

/**
 * GET /api/class-groups
 * Get all groups the authenticated student belongs to (with unreadCount)
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const groups = await getStudentGroups(userId);
    if (!groups || groups.length === 0) {
      sendSuccess(res, []);
      return;
    }

    const groupIds = groups.map((g) => g._id);

    // Fetch read records for this user across all their groups
    const readRecords = await ClassGroupRead.find({
      userId: new Types.ObjectId(userId),
      groupId: { $in: groupIds },
    }).lean();

    const readMap = new Map<string, Date>();
    for (const r of readRecords) {
      readMap.set(r.groupId.toString(), r.lastReadAt);
    }

    // Compute unread message count for each group
    const groupsWithUnread = await Promise.all(
      groups.map(async (group: any) => {
        const lastRead = readMap.get(group._id.toString());
        const filter: Record<string, unknown> = {
          groupId: group._id,
          senderId: { $ne: new Types.ObjectId(userId) },
        };
        if (lastRead) {
          filter['createdAt'] = { $gt: lastRead };
        }
        const unreadCount = await ClassGroupMessage.countDocuments(filter);
        return {
          ...group,
          unreadCount,
        };
      })
    );

    sendSuccess(res, groupsWithUnread);
  } catch (error) {
    logger.error('GET /class-groups error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch class groups');
  }
});

/**
 * GET /api/class-groups/:id/members
 * Get all members belonging to this class group
 */
router.get('/:id/members', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const groupId = String(req.params['id']);

    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    if (!Types.ObjectId.isValid(groupId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid group ID');
      return;
    }

    const member = await isGroupMember(userId, groupId);
    if (!member) {
      sendError(res, 403, 'NOT_MEMBER', 'You are not a member of this group');
      return;
    }

    const members = await getGroupMembers(groupId, userId);
    sendSuccess(res, members);
  } catch (error) {
    logger.error('GET /class-groups/:id/members error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch group members');
  }
});

/**
 * GET /api/class-groups/:id/messages
 * Get messages for a group (paginated, last 50, sorted by createdAt)
 */
router.get('/:id/messages', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const groupId = String(req.params['id']);

    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    if (!Types.ObjectId.isValid(groupId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid group ID');
      return;
    }

    const member = await isGroupMember(userId, groupId);
    if (!member) {
      sendError(res, 403, 'NOT_MEMBER', 'You are not a member of this group');
      return;
    }

    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor.trim() ? new Date(req.query.cursor) : null;
    const msgFilter: Record<string, unknown> = { groupId: new Types.ObjectId(groupId) };
    if (cursor && !Number.isNaN(cursor.getTime())) {
      msgFilter.createdAt = { $lt: cursor };
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const skip = cursor ? 0 : (page - 1) * limit;

    // Fetch newest messages first so active groups never get stuck showing only the oldest 50
    const [rawMessages, total] = await Promise.all([
      ClassGroupMessage.find(msgFilter)
        .populate('senderId', 'fullName email profileImageUrl bio year isOnline')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ClassGroupMessage.countDocuments({ groupId: new Types.ObjectId(groupId) }),
    ]);

    const messages = rawMessages.reverse();

    // Mark this group as read for the user
    ClassGroupRead.findOneAndUpdate(
      { userId: new Types.ObjectId(userId), groupId: new Types.ObjectId(groupId) },
      { lastReadAt: new Date() },
      { upsert: true }
    ).catch(() => {});

    sendSuccess(res, messages, 200, { page, limit, total });
  } catch (error) {
    logger.error('GET /class-groups/:id/messages error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch messages');
  }
});

/**
 * POST /api/class-groups/:id/messages
 * Send a message to a group
 */
router.post('/:id/messages', messageRateLimit, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const groupId = String(req.params['id']);

    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    if (!Types.ObjectId.isValid(groupId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid group ID');
      return;
    }

    const member = await isGroupMember(userId, groupId);
    if (!member) {
      sendError(res, 403, 'NOT_MEMBER', 'You are not a member of this group');
      return;
    }

    const { content } = req.body;
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      sendError(res, 400, 'INVALID_CONTENT', 'Message content is required');
      return;
    }
    if (content.trim().length > 2000) {
      sendError(res, 400, 'CONTENT_TOO_LONG', 'Message content cannot exceed 2000 characters');
      return;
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
          .update([userId, groupId.toLowerCase(), clientMessageId].join(':'))
          .digest('hex').slice(0, 24))
      : new Types.ObjectId();
    const message = await ClassGroupMessage.findOneAndUpdate(
      { _id: messageId },
      { $setOnInsert: {
        clientMessageId,
        groupId: new Types.ObjectId(groupId),
        senderId: new Types.ObjectId(userId),
        content: content.trim(),
      } },
      { new: true, upsert: true, runValidators: true }
    );
    if (!message || message.content !== content.trim() || String(message.senderId) !== userId ||
        String(message.groupId) !== groupId.toLowerCase()) {
      sendError(res, 409, 'MESSAGE_CONFLICT', 'Message ID already used');
      return;
    }

    const populated = await message.populate('senderId', 'fullName email profileImageUrl bio year isOnline');

    const io = getIO();
    if (io) {
      io.to(`group:${groupId}`).emit('class-group:message', {
        groupId,
        message: populated,
      });
    }

    sendSuccess(res, populated, 201);
  } catch (error) {
    logger.error('POST /class-groups/:id/messages error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to send message');
  }
});

/**
 * PATCH /api/class-groups/:id/read
 * Mark a class group as read for the current user
 */
router.patch('/:id/read', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const groupId = String(req.params['id']);

    if (!userId || !Types.ObjectId.isValid(groupId)) {
      sendError(res, 400, 'INVALID_REQUEST', 'Invalid request');
      return;
    }

    const member = await isGroupMember(userId, groupId);
    if (!member) {
      sendError(res, 403, 'NOT_MEMBER', 'You are not a member of this group');
      return;
    }

    await ClassGroupRead.findOneAndUpdate(
      { userId: new Types.ObjectId(userId), groupId: new Types.ObjectId(groupId) },
      { lastReadAt: new Date() },
      { upsert: true }
    );

    sendSuccess(res, { success: true });
  } catch (error) {
    logger.error('PATCH /class-groups/:id/read error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to mark group as read');
  }
});

export default router;
