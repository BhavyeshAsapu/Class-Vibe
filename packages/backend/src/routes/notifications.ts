/**
 * Notifications Routes — /api/notifications/*
 * Persistent, database-backed notifications scoped to the authenticated user.
 */

import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate } from '../middleware/auth';
import { generalRateLimit } from '../middleware/rateLimiter';
import { Notification } from '../models/Notification';
import { NotificationType } from '../types';
import { sendSuccess, sendError } from '../utils/response';
import { logger } from '../config/logger';

const router = Router();
router.use(authenticate);
router.use(generalRateLimit);

// Academic help notifications are shown exclusively on the Academic Help side
const NON_HELP_TYPES = {
  $nin: [
    NotificationType.ACADEMIC_HELP_REQUEST,
    NotificationType.ACADEMIC_HELP_ACCEPTED,
    NotificationType.ACADEMIC_HELP_REJECTED,
  ],
};

/**
 * GET /api/notifications?page=1
 * Paginated list of the user's notifications, newest first.
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const page  = Math.max(1, Number(req.query['page']) || 1);
    const limit = 30;
    const skip  = (page - 1) * limit;

    const baseFilter = {
      recipientId: new Types.ObjectId(userId),
      type: NON_HELP_TYPES,
    };

    const [notifications, total] = await Promise.all([
      Notification.find(baseFilter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Notification.countDocuments(baseFilter),
    ]);

    sendSuccess(res, notifications, 200, { page, limit, total });
  } catch (error) {
    logger.error('GET /notifications error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch notifications');
  }
});

/**
 * GET /api/notifications/unread-count
 * Returns just the unread count — used for sidebar badge.
 */
router.get('/unread-count', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const count = await Notification.countDocuments({
      recipientId: new Types.ObjectId(userId),
      isRead: false,
      type: NON_HELP_TYPES,
    });

    sendSuccess(res, { count });
  } catch (error) {
    logger.error('GET /notifications/unread-count error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to get unread count');
  }
});

/**
 * PATCH /api/notifications/read-all
 * Mark all notifications for the user as read.
 */
router.patch('/read-all', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    await Notification.updateMany(
      { recipientId: new Types.ObjectId(userId), isRead: false, type: NON_HELP_TYPES },
      { isRead: true, readAt: new Date() }
    );

    sendSuccess(res, { message: 'All notifications marked as read' });
  } catch (error) {
    logger.error('PATCH /notifications/read-all error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to mark notifications as read');
  }
});

/**
 * PATCH /api/notifications/:id/read
 * Mark a single notification as read.
 */
router.patch('/:id/read', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const id     = String(req.params['id']);
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid notification ID'); return; }

    const notif = await Notification.findOneAndUpdate(
      { _id: new Types.ObjectId(id), recipientId: new Types.ObjectId(userId) },
      { isRead: true, readAt: new Date() },
      { new: true }
    );

    if (!notif) { sendError(res, 404, 'NOT_FOUND', 'Notification not found'); return; }

    sendSuccess(res, notif);
  } catch (error) {
    logger.error('PATCH /notifications/:id/read error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to mark notification as read');
  }
});

export default router;
