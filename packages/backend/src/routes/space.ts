import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate } from '../middleware/auth';
import { generalRateLimit } from '../middleware/rateLimiter';
import { User } from '../models/User';
import { Organization } from '../models/Organization';
import { sendSuccess, sendError } from '../utils/response';
import { escapeRegex } from '../utils/sanitize';
import { getEffectiveSpaceAccess } from '../services/spaceAccessService';
import { logger } from '../config/logger';
import { AccountStatus, UserRole } from '../types/index';

const router = Router();
router.use(authenticate);
router.use(generalRateLimit);

/**
 * GET /api/space/my-access
 * Returns whether the current user has Space access and their current vibe/status
 */
router.get('/my-access', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const user = await User.findById(userId).select('isSpaceBlocked spaceStatus department').lean();
    const { hasAccess, globalEnabled, isSpaceBlocked } = await getEffectiveSpaceAccess(user);
    sendSuccess(res, {
      hasAccess,
      globalEnabled,
      isSpaceBlocked,
      spaceStatus: user?.spaceStatus || '',
      department: user?.department || '',
    });
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to check space access');
  }
});

/**
 * PATCH /api/space/my-status
 * Update student's Space vibe status / goal
 * Body: { spaceStatus: string }
 */
router.patch('/my-status', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const me = await User.findById(userId).select('isSpaceBlocked').lean();
    const { hasAccess, globalEnabled, isSpaceBlocked } = await getEffectiveSpaceAccess(me);
    if (!hasAccess) {
      sendError(
        res,
        403,
        globalEnabled ? 'SPACE_USER_BLOCKED' : 'SPACE_DISABLED',
        globalEnabled
          ? 'Your access to Space has been blocked by an administrator'
          : 'Space is currently disabled by the administrator'
      );
      return;
    }

    const { spaceStatus } = req.body;
    const cleanStatus = typeof spaceStatus === 'string' ? spaceStatus.trim().slice(0, 120) : '';

    const user = await User.findByIdAndUpdate(
      userId,
      { spaceStatus: cleanStatus },
      { new: true }
    ).select('spaceStatus');

    sendSuccess(res, { spaceStatus: user?.spaceStatus || '' });
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update space status');
  }
});

/**
 * GET /api/space/search
 * Global student search — only accessible to users with hasSpaceAccess
 * Query: q (search string), year (1-4), page (default 1), limit (default 20, max 50)
 *
 * Searches across: fullName, email, and organization name.
 */
router.get('/search', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    // Verify effective space access (global enabled + user not blocked)
    const me = await User.findById(userId).select('isSpaceBlocked').lean();
    const { hasAccess, globalEnabled } = await getEffectiveSpaceAccess(me);
    if (!hasAccess) {
      sendError(
        res,
        403,
        globalEnabled ? 'SPACE_USER_BLOCKED' : 'SPACE_DISABLED',
        globalEnabled
          ? 'Your access to Space has been blocked by an administrator'
          : 'Space is currently disabled by the administrator'
      );
      return;
    }

    const { q, year: rawYear, department: rawDept, page: rawPage, limit: rawLimit } = req.query;
    const page  = Math.max(1, Number(rawPage) || 1);
    const limit = Math.min(50, Math.max(1, Number(rawLimit) || 20));
    const skip  = (page - 1) * limit;

    const rawSearch = String(q || '').trim();
    const searchStr = escapeRegex(rawSearch);
    const yearNum   = rawYear ? Number(rawYear) : null;
    const deptStr   = rawDept ? escapeRegex(String(rawDept).trim()) : null;

    const filter: Record<string, unknown> = {
      _id:            { $ne: new Types.ObjectId(userId) },
      role:           UserRole.STUDENT,
      accountStatus:  AccountStatus.ACTIVE,
      isSpaceBlocked: { $ne: true },
    };

    if (deptStr) {
      filter.department = { $regex: deptStr, $options: 'i' };
    }

    // ── Year filter ───────────────────────────────────────────────────────────
    if (yearNum && [1, 2, 3, 4].includes(yearNum)) {
      filter.$or = [
        { year:        yearNum },
        { currentYear: yearNum },
      ];
    }

    // ── Text search: name, email, org name, department, or vibe/status ────────
    if (rawSearch.length >= 2) {
      // Find org IDs whose name matches the query string
      const matchingOrgs = await Organization.find({
        name: { $regex: searchStr, $options: 'i' },
        isActive: true,
      }).select('_id').lean();
      const orgIds = matchingOrgs.map((o) => o._id);

      const textConditions: Record<string, unknown>[] = [
        { fullName:    { $regex: searchStr, $options: 'i' } },
        { email:       { $regex: searchStr, $options: 'i' } },
        { department:  { $regex: searchStr, $options: 'i' } },
        { spaceStatus: { $regex: searchStr, $options: 'i' } },
      ];
      if (orgIds.length > 0) {
        textConditions.push({ organizationId: { $in: orgIds } });
      }

      // Merge with existing year $or if present
      if (filter.$or) {
        filter.$and = [
          { $or: filter.$or as unknown[] },
          { $or: textConditions },
        ];
        delete filter.$or;
      } else {
        filter.$or = textConditions;
      }
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select('fullName email profileImageUrl year currentYear organizationId isOnline lastSeen department section bio spaceStatus helpKarma')
        .populate('organizationId', 'name shortName')
        .sort({ fullName: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    sendSuccess(res, {
      users,
      total,
      page,
      limit,
      hasMore: skip + users.length < total,
    });
  } catch (error) {
    logger.error('GET /space/search error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Search failed');
  }
});

export default router;
