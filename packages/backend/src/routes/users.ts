import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { authenticate } from '../middleware/auth';
import { generalRateLimit, fileUploadRateLimit, searchRateLimit } from '../middleware/rateLimiter';
import { User } from '../models/User';
import { isGlobalSpaceEnabled } from '../services/spaceAccessService';
import { UserRole } from '../types/index';
import { sendSuccess, sendError } from '../utils/response';
import { escapeRegex } from '../utils/sanitize';
import { logger } from '../config/logger';

const router = Router();
router.use(authenticate);
router.use(generalRateLimit);

/**
 * GET /api/users/search
 * Search for users within the same organization.
 */
router.get('/search', searchRateLimit, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;
    if (!userId || !orgId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const { q, department, year, section, limit: rawLimit } = req.query;
    const limit = Math.min(50, Math.max(1, Number(rawLimit) || 20));

    const filter: Record<string, unknown> = {
      organizationId: new Types.ObjectId(orgId),
      _id: { $ne: new Types.ObjectId(userId) },
    };

    if (department) filter.department = { $regex: escapeRegex(String(department).trim().slice(0, 100)), $options: 'i' };
    if (year !== undefined && year !== '') {
      const parsedYear = Number(year);
      if (![1, 2, 3, 4].includes(parsedYear)) {
        sendError(res, 400, 'INVALID_YEAR', 'Year must be 1, 2, 3, or 4');
        return;
      }
      filter.$or = [{ year: parsedYear }, { currentYear: parsedYear }];
    }
    if (section) filter.section = { $regex: escapeRegex(String(section).trim().slice(0, 50)), $options: 'i' };

    if (q) {
      const rawQs = String(q).trim().slice(0, 100);
      const qs = escapeRegex(rawQs);
      if (rawQs.length >= 2) {
        const textOr = [
          { fullName: { $regex: qs, $options: 'i' } },
          { studentId: { $regex: qs, $options: 'i' } },
          { department: { $regex: qs, $options: 'i' } },
        ];
        if (filter.$or) {
          filter.$and = [{ $or: filter.$or as unknown[] }, { $or: textOr }];
          delete filter.$or;
        } else {
          filter.$or = textOr;
        }
      }
    }

    const users = await User.find(filter)
      .select('fullName email studentId profileImageUrl currentYear department section isOnline lastSeen')
      .limit(limit)
      .lean();

    sendSuccess(res, users);
  } catch (error) {
    logger.error('User search error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Search failed');
  }
});

/**
 * GET /api/users/me
 * Get current user's full profile.
 */
router.get('/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const user = await User.findById(userId)
      .populate('organizationId', 'name isActive')
      .lean();

    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    sendSuccess(res, {
      ...user,
      year:           user.year ?? user.currentYear ?? null,
      organizationId: user.organizationId
        ? (user.organizationId as any)._id?.toString() ?? user.organizationId.toString()
        : null,
    });
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to get profile');
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  },
});

/**
 * POST /api/users/me/avatar
 * Upload and process profile avatar (converts to WebP, 256x256, cropped)
 */
router.post('/me/avatar', fileUploadRateLimit, upload.single('avatar'), async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    if (!req.file) {
      sendError(res, 400, 'NO_FILE', 'Please select an image file to upload');
      return;
    }

    const uploadDir = path.join(process.cwd(), 'uploads', 'avatars');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filename = `${userId}-${Date.now()}.webp`;
    const filepath = path.join(uploadDir, filename);

    // Process image with Sharp: resize to 256x256, crop to square, convert to webp
    await sharp(req.file.buffer)
      .resize(256, 256, { fit: 'cover', position: 'center' })
      .webp({ quality: 85 })
      .toFile(filepath);

    const profileImageUrl = `/uploads/avatars/${filename}`;

    const prev = await User.findById(userId).select('profileImageUrl').lean();

    const user = await User.findByIdAndUpdate(
      userId,
      { profileImageUrl },
      { new: true }
    ).select('profileImageUrl fullName email');

    // Best-effort cleanup of previous local avatar file
    if (prev?.profileImageUrl && prev.profileImageUrl.startsWith('/uploads/avatars/')) {
      const oldPath = path.join(uploadDir, path.basename(prev.profileImageUrl));
      if (oldPath !== filepath) {
        fs.promises.unlink(oldPath).catch(() => {});
      }
    }

    sendSuccess(res, {
      profileImageUrl,
      user,
      message: 'Profile picture updated successfully',
    });
  } catch (error) {
    logger.error('POST /users/me/avatar error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to upload profile picture');
  }
});

/**
 * PATCH /api/users/me
 * Update current user's editable profile fields.
 */
router.patch('/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const allowed = ['fullName', 'bio', 'department', 'spaceStatus'];
    const updates: Record<string, unknown> = {};
    allowed.forEach((k) => {
      if (k in req.body && typeof req.body[k] === 'string') {
        updates[k] = req.body[k].trim();
      }
    });

    const user = await User.findByIdAndUpdate(userId, updates, { new: true, runValidators: true })
      .populate('organizationId', 'name shortName currentAcademicYear currentSemester');

    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    sendSuccess(res, user);
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update profile');
  }
});

/**
 * PATCH /api/users/me/privacy
 */
router.patch('/me/privacy', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const allowed = ['whoCanSendFriendRequests', 'whoCanSendMessages', 'allowAcademicHelpRequests', 'showOnlineStatus', 'showLastSeen', 'profileVisibility'];
    const updates: Record<string, unknown> = {};
    allowed.forEach((k) => { if (k in req.body) updates[`privacySettings.${k}`] = req.body[k]; });

    const user = await User.findByIdAndUpdate(userId, updates, { new: true, runValidators: true });
    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    sendSuccess(res, user.privacySettings);
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update privacy settings');
  }
});

/**
 * PATCH /api/users/me/notifications
 */
router.patch('/me/notifications', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const allowed = ['messages', 'friendRequests', 'academicHelp', 'mentions', 'classGroupMessages'];
    const updates: Record<string, unknown> = {};
    allowed.forEach((k) => { if (k in req.body) updates[`notificationSettings.${k}`] = req.body[k]; });

    const user = await User.findByIdAndUpdate(userId, updates, { new: true, runValidators: true });
    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    sendSuccess(res, user.notificationSettings);
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update notification settings');
  }
});

/**
 * PATCH /api/users/me/year
 * Update the authenticated student's academic year (1–4).
 * Syncs timetable year and group memberships immediately.
 */
router.patch('/me/year', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const { year } = req.body;
    if (![1, 2, 3, 4].includes(Number(year))) {
      sendError(res, 400, 'INVALID_YEAR', 'Year must be 1, 2, 3, or 4'); return;
    }

    const user = await User.findById(userId);
    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    if (user.role !== 'STUDENT' as any) {
      sendError(res, 403, 'FORBIDDEN', 'Only students can update year'); return;
    }

    user.year = Number(year);
    user.currentYear = Number(year);
    await user.save();

    const { StudentTimetable } = await import('../models/StudentTimetable');
    await StudentTimetable.updateOne({ userId: user._id }, { year: Number(year) });

    const { syncStudentGroups } = await import('../services/groupService');
    await syncStudentGroups(userId);

    const updated = await User.findById(userId).populate('organizationId', 'name').lean();

    sendSuccess(res, updated);
  } catch (error) {
    logger.error('PATCH /users/me/year error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update year');
  }
});

/**
 * GET /api/users/me/blocked
 * List users blocked by the authenticated user.
 */
router.get('/me/blocked', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const user = await User.findById(userId)
      .select('blockedUsers')
      .populate('blockedUsers', 'fullName email profileImageUrl year currentYear')
      .lean();

    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    const list = Array.isArray((user as any).blockedUsers)
      ? (user as any).blockedUsers.filter((u: any) => u && typeof u === 'object')
      : [];

    sendSuccess(res, list);
  } catch (error) {
    logger.error('GET /users/me/blocked error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to load blocked users');
  }
});

/**
 * POST /api/users/me/block/:targetUserId
 * Block a user from sending personal messages until unblocked.
 */
router.post('/me/block/:targetUserId', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const targetUserId = String(req.params['targetUserId']);
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(targetUserId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid target user ID');
      return;
    }
    if (targetUserId === userId) {
      sendError(res, 400, 'SELF_BLOCK', 'You cannot block yourself');
      return;
    }

    const target = await User.findById(targetUserId).select('_id role').lean();
    if (!target) {
      sendError(res, 404, 'NOT_FOUND', 'User not found');
      return;
    }
    if (target.role === UserRole.ADMIN) {
      sendError(res, 403, 'FORBIDDEN', 'Cannot block an administrator');
      return;
    }

    await User.updateOne(
      { _id: new Types.ObjectId(userId) },
      { $addToSet: { blockedUsers: new Types.ObjectId(targetUserId) } }
    );

    const { getIO } = await import('../websocket/socketServer');
    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit('direct:block-updated', { blockerId: userId, blockedId: targetUserId, blocked: true });
      io.to(`user:${targetUserId}`).emit('direct:block-updated', { blockerId: userId, blockedId: targetUserId, blocked: true });
    }

    sendSuccess(res, { blocked: true, userId: targetUserId });
  } catch (error) {
    logger.error('POST /users/me/block/:targetUserId error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to block user');
  }
});

/**
 * DELETE /api/users/me/block/:targetUserId
 * Unblock a previously blocked user.
 */
router.delete('/me/block/:targetUserId', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const targetUserId = String(req.params['targetUserId']);
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(targetUserId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid target user ID');
      return;
    }

    await User.updateOne(
      { _id: new Types.ObjectId(userId) },
      { $pull: { blockedUsers: new Types.ObjectId(targetUserId) } }
    );

    const { getIO } = await import('../websocket/socketServer');
    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit('direct:block-updated', { blockerId: userId, blockedId: targetUserId, blocked: false });
      io.to(`user:${targetUserId}`).emit('direct:block-updated', { blockerId: userId, blockedId: targetUserId, blocked: false });
    }

    sendSuccess(res, { blocked: false, userId: targetUserId });
  } catch (error) {
    logger.error('DELETE /users/me/block/:targetUserId error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to unblock user');
  }
});

/**
 * GET /api/users/me/blocked-groups
 * List personal friend groups blocked by the authenticated user.
 */
router.get('/me/blocked-groups', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const user = await User.findById(userId)
      .select('blockedGroups')
      .populate({ path: 'blockedGroups', select: 'name isGroup participants createdAt' })
      .lean();

    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    const list = Array.isArray((user as any).blockedGroups)
      ? (user as any).blockedGroups
          .filter((g: any) => g && typeof g === 'object' && g.isGroup)
          .map((g: any) => ({
            _id: g._id?.toString(),
            id: g._id?.toString(),
            name: g.name || 'Friend Group',
            memberCount: Array.isArray(g.participants) ? g.participants.length : 0,
            createdAt: g.createdAt,
          }))
      : [];

    sendSuccess(res, list);
  } catch (error) {
    logger.error('GET /users/me/blocked-groups error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to load blocked groups');
  }
});

/**
 * DELETE /api/users/me/blocked-groups/:chatId
 * Unblock a previously blocked personal friend group and rejoin it automatically.
 * Only rejoins if chatId was actually in the authenticated user's blockedGroups.
 */
router.delete('/me/blocked-groups/:chatId', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const chatId = String(req.params['chatId']);
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(chatId)) {
      sendError(res, 400, 'INVALID_ID', 'Invalid group ID');
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    const chatObjectId = new Types.ObjectId(chatId);

    // Atomically verify & pull so only someone who actually blocked this group can rejoin it
    const pulled = await User.findOneAndUpdate(
      { _id: userObjectId, blockedGroups: chatObjectId },
      { $pull: { blockedGroups: chatObjectId } },
      { new: false }
    ).select('_id').lean();

    let rejoinedChat: any = null;
    if (pulled) {
      const { DirectChat } = await import('../models/DirectChat');
      const updated = await DirectChat.findOneAndUpdate(
        { _id: chatObjectId, isGroup: true },
        { $addToSet: { participants: userObjectId } },
        { new: true }
      )
        .populate('participants', 'fullName email profileImageUrl bio year currentYear isOnline lastSeen')
        .lean();

      if (updated) {
        const firstPid = Array.isArray(updated.participants) && updated.participants.length > 0
          ? String((updated.participants[0] as any)?._id || (updated.participants[0] as any)?.id || updated.participants[0])
          : '';
        const creatorId = updated.createdBy ? updated.createdBy.toString() : firstPid;
        const adminSet = new Set<string>(
          Array.isArray((updated as any).admins)
            ? (updated as any).admins.map((id: any) => id.toString()).filter(Boolean)
            : []
        );
        if (creatorId) adminSet.add(creatorId);
        const blockedMemberIds = Array.isArray((updated as any).blockedMembers)
          ? (updated as any).blockedMembers.map((id: any) => id.toString()).filter((id: string) => id && id !== creatorId)
          : [];

        rejoinedChat = {
          ...updated,
          isGroup: true,
          createdBy: creatorId || updated.createdBy,
          admins: Array.from(adminSet),
          blockedMembers: blockedMemberIds,
          isChatClosed: Boolean((updated as any).isChatClosed),
          isCreator: creatorId === userId,
          isAdmin: adminSet.has(userId),
          isBlockedInGroup: blockedMemberIds.includes(userId),
          isBlockedGroup: false,
          isMuted: Array.isArray((updated as any).mutedBy)
            ? (updated as any).mutedBy.some((id: any) => id.toString() === userId)
            : false,
          blockedByMe: false,
          blockedMe: false,
          unreadCount: 0,
        };
      }
    }

    const { getIO } = await import('../websocket/socketServer');
    const io = getIO();
    if (io) {
      io.to(`user:${userId}`).emit('direct:blocked-groups-updated', { chatId, blocked: false, rejoined: Boolean(rejoinedChat) });
      io.to(`user:${userId}`).emit('direct-chat:updated', { chatId });
      if (rejoinedChat && Array.isArray(rejoinedChat.participants)) {
        rejoinedChat.participants.forEach((p: any) => {
          const pid = String(p?._id || p?.id || '');
          if (pid && pid !== userId) {
            io.to(`user:${pid}`).emit('direct-chat:updated', { chatId });
          }
        });
      }
    }

    sendSuccess(res, { blocked: false, chatId, rejoined: Boolean(rejoinedChat), chat: rejoinedChat });
  } catch (error) {
    logger.error('DELETE /users/me/blocked-groups/:chatId error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to unblock group');
  }
});

/**
 * GET /api/users/:userId
 * Get another user's public profile.
 */
router.get('/:userId', async (req: Request, res: Response): Promise<void> => {
  try {
    const meId = req.user?.id;
    const userId = String(req.params['userId']);
    if (!meId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(userId)) { sendError(res, 400, 'INVALID_ID', 'Invalid user ID'); return; }

    const user = await User.findById(userId)
      .select('fullName email role accountStatus organizationId year currentYear profileImageUrl bio department spaceStatus isOnline lastSeen helpKarma helpfulCount privacySettings')
      .populate('organizationId', 'name shortName')
      .lean();

    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }

    const isSelf = meId === userId;
    const isAdminViewer = req.user?.role === UserRole.ADMIN;

    // Never expose administrator profile to students
    if (!isSelf && !isAdminViewer && user.role === UserRole.ADMIN) {
      sendError(res, 404, 'NOT_FOUND', 'User not found');
      return;
    }

    // Enforce organization boundary when Space is globally disabled
    if (!isSelf && !isAdminViewer) {
      const spaceEnabled = await isGlobalSpaceEnabled();
      const targetOrgId = (user.organizationId as any)?._id?.toString() ?? user.organizationId?.toString();
      if (!spaceEnabled && req.user?.organizationId && targetOrgId && req.user.organizationId !== targetOrgId) {
        sendError(res, 403, 'FORBIDDEN', 'Profile is outside your organization');
        return;
      }
    }

    const { privacySettings, ...publicFields } = user as any;
    const hideOnline = !isSelf && !isAdminViewer && privacySettings?.showOnlineStatus === false;
    const hideLastSeen = !isSelf && !isAdminViewer && privacySettings?.showLastSeen === false;

    sendSuccess(res, {
      ...publicFields,
      isOnline: hideOnline ? false : publicFields.isOnline,
      lastSeen: hideLastSeen ? undefined : publicFields.lastSeen,
    });
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to get user profile');
  }
});

export default router;
