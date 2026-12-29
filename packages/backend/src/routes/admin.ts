/**
 * Admin Routes — /api/admin/*
 * All routes protected by requireRole(UserRole.ADMIN).
 * Server-side enforcement: no client-side hiding alone.
 */

import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate, requireRole } from '../middleware/auth';
import { generalRateLimit } from '../middleware/rateLimiter';
import { UserRole, AccountStatus, NotificationType } from '../types/index';
import { Organization } from '../models/Organization';
import { User } from '../models/User';
import { SectionCode } from '../models/SectionCode';
import { StudentTimetable } from '../models/StudentTimetable';
import { ClassGroup } from '../models/ClassGroup';
import { ClassGroupMessage } from '../models/ClassGroupMessage';
import { ClassGroupRead } from '../models/ClassGroupRead';
import { DirectChatMessage } from '../models/DirectChatMessage';
import { AcademicHelpRequest } from '../models/AcademicHelpRequest';
import { Notification } from '../models/Notification';
import { AdminNotificationLog } from '../models/AdminNotificationLog';
import { Session } from '../models/Session';
import { syncStudentGroups } from '../services/groupService';
import { isGlobalSpaceEnabled, setGlobalSpaceEnabled, getGlobalSystemSettings, setLogoutPlacement, setMobileNavPlacement, updateDashboardStats } from '../services/spaceAccessService';
import { invalidateAllSessions } from '../auth/tokenService';
import { getOnlineUserIds, getIO, disconnectUserSockets } from '../websocket/socketServer';
import fs from 'fs';
import path from 'path';
import { sendSuccess, sendError } from '../utils/response';
import { escapeRegex } from '../utils/sanitize';
import { logger } from '../config/logger';

const router = Router();

// ── All admin routes require authentication + ADMIN role ─────────────────────
router.use(authenticate);
router.use(requireRole(UserRole.ADMIN));
router.use(generalRateLimit);

// ═══════════════════════════════════════════════════════════════════════════════
// OVERVIEW
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/overview
 * Stats: totalUsers, onlineUsers, usersByOrg
 */
router.get('/overview', async (req: Request, res: Response): Promise<void> => {
  try {
    const onlineIds = Array.from(getOnlineUserIds());
    const validOnlineObjectIds = onlineIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    const [
      totalUsers,
      onlineUsers,
      orgs,
      counts,
      directMsgCount,
      groupMsgCount,
      totalHelpRequests,
      resolvedHelpRequests,
      activeClassGroupsCount,
      topHelpSubjects,
    ] = await Promise.all([
      User.countDocuments({ role: { $ne: UserRole.ADMIN } }),
      User.countDocuments({
        role: { $ne: UserRole.ADMIN },
        $or: [
          { isOnline: true },
          { _id: { $in: validOnlineObjectIds } },
        ],
      }),
      Organization.find({}).sort({ name: 1 }).lean(),
      User.aggregate([
        { $match: { role: { $ne: UserRole.ADMIN } } },
        { $group: { _id: '$organizationId', count: { $sum: 1 } } },
      ]),
      DirectChatMessage.countDocuments(),
      ClassGroupMessage.countDocuments(),
      AcademicHelpRequest.countDocuments(),
      AcademicHelpRequest.countDocuments({ isResolved: true }),
      ClassGroup.countDocuments({ memberCount: { $gt: 0 } }),
      AcademicHelpRequest.aggregate([
        { $group: { _id: '$subject', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
        { $project: { subject: '$_id', count: 1, _id: 0 } },
      ]),
    ]);

    const countMap: Record<string, number> = {};
    counts.forEach((c: any) => {
      if (c._id) {
        countMap[c._id.toString()] = c.count;
      }
    });

    const orgIds = orgs.map((o: any) => o._id);
    const usersByOrg = orgs.map((o: any) => {
      const idStr = o._id.toString();
      const count = countMap[idStr] ?? 0;
      return {
        orgId: idStr,
        organizationId: idStr,
        orgName: o.name,
        organizationName: o.name,
        count,
      };
    });

    // Handle any users without organization or with removed organization
    const unassignedCount = await User.countDocuments({
      role: { $ne: UserRole.ADMIN },
      $or: [
        { organizationId: null },
        { organizationId: { $exists: false } },
        { organizationId: { $nin: orgIds } },
      ],
    });

    if (unassignedCount > 0) {
      usersByOrg.push({
        orgId: 'unassigned',
        organizationId: 'unassigned',
        orgName: 'Unassigned',
        organizationName: 'Unassigned',
        count: unassignedCount,
      });
    }

    sendSuccess(res, {
      totalUsers,
      onlineUsers,
      usersByOrg,
      engagement: {
        totalMessages: directMsgCount + groupMsgCount,
        directMessages: directMsgCount,
        groupMessages: groupMsgCount,
        totalHelpRequests,
        resolvedHelpRequests,
        activeClassGroupsCount,
        topHelpSubjects,
      },
    });
  } catch (error) {
    logger.error('GET /admin/overview error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to load overview');
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// USERS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/users?orgId=&search=&page=
 */
router.get('/users', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgId, search } = req.query;
    const page = Math.max(1, parseInt(String(req.query.page ?? ''), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? ''), 10) || 30));
    const filter: Record<string, unknown> = { role: UserRole.STUDENT };

    if (orgId && Types.ObjectId.isValid(String(orgId))) {
      filter.organizationId = new Types.ObjectId(String(orgId));
    }
    if (search) {
      const q = escapeRegex(String(search).trim().slice(0, 100));
      if (q) {
        filter.$or = [
          { fullName: { $regex: q, $options: 'i' } },
          { email: { $regex: q, $options: 'i' } },
        ];
      }
    }

    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([
      User.find(filter)
        .populate('organizationId', 'name')
        .select('fullName email organizationId year currentYear accountStatus isOnline role createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    sendSuccess(res, users, 200, { page, limit, total });
  } catch (error) {
    logger.error('GET /admin/users error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch users');
  }
});

/**
 * POST /api/admin/users/:id/block
 */
router.post('/users/:id/block', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid user ID'); return; }

    const user = await User.findById(id);
    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }
    if (user.role === UserRole.ADMIN) {
      sendError(res, 403, 'FORBIDDEN', 'Cannot block the administrator account'); return;
    }

    user.accountStatus = AccountStatus.SUSPENDED;
    user.isOnline = false;
    await user.save();
    await invalidateAllSessions(user._id);
    disconnectUserSockets(id);
    // Re-sync groups (blocked users leave groups)
    await syncStudentGroups(id);

    sendSuccess(res, { message: 'User blocked' });
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to block user');
  }
});

/**
 * POST /api/admin/users/:id/unblock
 */
router.post('/users/:id/unblock', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid user ID'); return; }

    const user = await User.findById(id);
    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }
    if (user.role === UserRole.ADMIN) {
      sendError(res, 403, 'FORBIDDEN', 'Cannot modify the administrator account'); return;
    }

    user.accountStatus = AccountStatus.ACTIVE;
    await user.save();
    await syncStudentGroups(id);

    sendSuccess(res, { message: 'User unblocked' });
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to unblock user');
  }
});

/**
 * DELETE /api/admin/users/:id
 */
router.delete('/users/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid user ID'); return; }

    const user = await User.findById(id);
    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }
    if (user.role === UserRole.ADMIN) {
      sendError(res, 403, 'FORBIDDEN', 'Cannot delete the administrator account'); return;
    }

    // Suspend + delete timetable and re-sync groups BEFORE deleting the user doc
    // so syncStudentGroups still sees organizationId and decrements/removes groups cleanly.
    const oid = new Types.ObjectId(id);
    const avatarUrl = user.profileImageUrl;
    user.accountStatus = AccountStatus.SUSPENDED;
    user.isOnline = false;
    await user.save();
    await StudentTimetable.deleteOne({ userId: oid });
    await syncStudentGroups(id);
    await invalidateAllSessions(oid);
    disconnectUserSockets(id);

    await Promise.all([
      AcademicHelpRequest.deleteMany({ $or: [{ requesterId: oid }, { targetUserId: oid }] }),
      Notification.deleteMany({ recipientId: oid }),
      ClassGroupRead.deleteMany({ userId: oid }),
      Session.deleteMany({ userId: oid }),
      User.deleteOne({ _id: oid }),
    ]);

    if (avatarUrl && avatarUrl.startsWith('/uploads/avatars/')) {
      const avatarPath = path.join(process.cwd(), 'uploads', 'avatars', path.basename(avatarUrl));
      fs.promises.unlink(avatarPath).catch(() => {});
    }

    sendSuccess(res, { message: 'User deleted' });
  } catch (error) {
    logger.error('DELETE /admin/users/:id error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to delete user');
  }
});

/**
 * PATCH /api/admin/users/:id/year — Admin changes a user's year
 */
router.patch('/users/:id/year', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    const { year } = req.body;
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid user ID'); return; }
    if (![1, 2, 3, 4].includes(Number(year))) {
      sendError(res, 400, 'INVALID_YEAR', 'Year must be 1, 2, 3, or 4'); return;
    }

    const user = await User.findById(id);
    if (!user) { sendError(res, 404, 'NOT_FOUND', 'User not found'); return; }
    if (user.role === UserRole.ADMIN) {
      sendError(res, 403, 'FORBIDDEN', 'Cannot modify administrator account'); return;
    }

    user.year = Number(year);
    user.currentYear = Number(year);
    await user.save();
    // Update timetable's year and re-sync groups
    await StudentTimetable.updateOne({ userId: new Types.ObjectId(id) }, { year: Number(year) });
    await syncStudentGroups(id);

    sendSuccess(res, { message: 'Year updated', year: Number(year) });
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update year');
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// ORGANIZATIONS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/organizations
 */
router.get('/organizations', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgs = await Organization.find({}).sort({ name: 1 }).lean();
    const orgIds = orgs.map((o: any) => o._id);

    const counts = await User.aggregate([
      { $match: { organizationId: { $in: orgIds }, role: UserRole.STUDENT } },
      { $group: { _id: '$organizationId', count: { $sum: 1 } } },
    ]);
    const countMap: Record<string, number> = {};
    counts.forEach((c: any) => { countMap[c._id.toString()] = c.count; });

    const result = orgs.map((o: any) => ({
      ...o,
      memberCount: countMap[o._id.toString()] ?? 0,
    }));

    sendSuccess(res, result);
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch organizations');
  }
});

/**
 * POST /api/admin/organizations — Create org
 */
router.post('/organizations', async (req: Request, res: Response): Promise<void> => {
  try {
    const { name } = req.body;
    if (typeof name !== 'string' || !name.trim()) { sendError(res, 400, 'MISSING_NAME', 'Organization name is required'); return; }
    if (name.trim().length > 200) { sendError(res, 400, 'INVALID_NAME', 'Organization name cannot exceed 200 characters'); return; }

    const org = await Organization.create({ name: name.trim(), isActive: true });
    sendSuccess(res, org, 201);
  } catch (error: any) {
    if (error.code === 11000) {
      sendError(res, 409, 'DUPLICATE', 'An organization with that name already exists');
    } else {
      sendError(res, 500, 'INTERNAL_ERROR', 'Failed to create organization');
    }
  }
});

/**
 * PATCH /api/admin/organizations/:id — Rename org
 */
router.patch('/organizations/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    const { name } = req.body;
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid org ID'); return; }
    if (typeof name !== 'string' || !name.trim()) { sendError(res, 400, 'MISSING_NAME', 'Organization name is required'); return; }
    if (name.trim().length > 200) { sendError(res, 400, 'INVALID_NAME', 'Organization name cannot exceed 200 characters'); return; }

    const org = await Organization.findByIdAndUpdate(
      id,
      { name: name.trim() },
      { new: true }
    );
    if (!org) { sendError(res, 404, 'NOT_FOUND', 'Organization not found'); return; }

    sendSuccess(res, org);
  } catch (error: any) {
    if (error?.code === 11000) {
      sendError(res, 409, 'DUPLICATE', 'An organization with that name already exists');
    } else {
      sendError(res, 500, 'INTERNAL_ERROR', 'Failed to rename organization');
    }
  }
});

/**
 * DELETE /api/admin/organizations/:id
 * Deletes org + all students + timetables + groups + messages + help requests
 */
router.delete('/organizations/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid org ID'); return; }

    const oid = new Types.ObjectId(id);
    const org = await Organization.findById(oid);
    if (!org) { sendError(res, 404, 'NOT_FOUND', 'Organization not found'); return; }

    // Get all groups for this org to delete their messages
    const groups = await ClassGroup.find({ organizationId: oid }).select('_id').lean();
    const groupIds = groups.map((g: any) => g._id);

    await Promise.all([
      // Delete student users in org
      User.deleteMany({ organizationId: oid, role: UserRole.STUDENT }),
      // Delete timetables for org
      StudentTimetable.deleteMany({ organizationId: oid }),
      // Delete section codes for org
      SectionCode.deleteMany({ organizationId: oid }),
      // Delete groups and their messages
      ClassGroup.deleteMany({ organizationId: oid }),
      ClassGroupMessage.deleteMany({ groupId: { $in: groupIds } }),
      // Delete help requests for org
      AcademicHelpRequest.deleteMany({ organizationId: oid }),
      // Delete notifications related to org
      Notification.deleteMany({ organizationId: oid }),
    ]);

    await Organization.deleteOne({ _id: oid });
    sendSuccess(res, { message: 'Organization and all related data deleted' });
  } catch (error) {
    logger.error('DELETE /admin/organizations/:id error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to delete organization');
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// SECTIONS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/sections?orgId=
 */
router.get('/sections', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgId } = req.query;
    if (!orgId || !Types.ObjectId.isValid(String(orgId))) {
      sendError(res, 400, 'MISSING_ORG', 'orgId is required'); return;
    }

    const sections = await SectionCode.find({
      organizationId: new Types.ObjectId(String(orgId)),
    }).sort({ code: 1 }).lean();

    sendSuccess(res, sections);
  } catch (error) {
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch sections');
  }
});

/**
 * POST /api/admin/sections — Create section code
 * Body: { orgId, code }
 */
router.post('/sections', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgId, code } = req.body;
    if (!orgId || !Types.ObjectId.isValid(orgId)) {
      sendError(res, 400, 'MISSING_ORG', 'orgId is required'); return;
    }
    if (typeof code !== 'string' || !code.trim()) { sendError(res, 400, 'MISSING_CODE', 'Section code is required'); return; }

    // Check org exists
    const org = await Organization.findById(orgId);
    if (!org) { sendError(res, 404, 'ORG_NOT_FOUND', 'Organization not found'); return; }

    const section = await SectionCode.create({
      organizationId: new Types.ObjectId(orgId),
      code: code.trim().toUpperCase(),
      isActive: true,
    });
    sendSuccess(res, section, 201);
  } catch (error: any) {
    if (error.code === 11000) {
      sendError(res, 409, 'DUPLICATE', 'A section with that code already exists in this organization');
    } else {
      sendError(res, 500, 'INTERNAL_ERROR', 'Failed to create section');
    }
  }
});

/**
 * POST /api/admin/sections/bulk-import — Bulk import section codes
 * Body: { orgId, codes: string[] | string }
 */
router.post('/sections/bulk-import', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgId, codes: rawCodes } = req.body;
    if (!orgId || !Types.ObjectId.isValid(orgId)) {
      sendError(res, 400, 'MISSING_ORG', 'Valid orgId is required');
      return;
    }

    const org = await Organization.findById(orgId);
    if (!org) {
      sendError(res, 404, 'ORG_NOT_FOUND', 'Organization not found');
      return;
    }

    let codeList: string[] = [];
    if (Array.isArray(rawCodes)) {
      codeList = rawCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean);
    } else if (typeof rawCodes === 'string') {
      codeList = rawCodes
        .split(/[\n,;]+/)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);
    }

    // Deduplicate and bound
    const uniqueCodes = Array.from(new Set(codeList));
    if (uniqueCodes.length === 0) {
      sendError(res, 400, 'NO_CODES', 'At least one valid section code is required');
      return;
    }
    if (uniqueCodes.length > 500) {
      sendError(res, 400, 'TOO_MANY_CODES', 'Cannot import more than 500 section codes at once');
      return;
    }

    let createdCount = 0;
    let existingCount = 0;

    for (const code of uniqueCodes) {
      try {
        await SectionCode.create({
          organizationId: new Types.ObjectId(orgId),
          code,
          isActive: true,
        });
        createdCount++;
      } catch (err: any) {
        if (err.code === 11000) {
          existingCount++;
        } else {
          logger.error('Bulk section import item error', { code, error: err });
        }
      }
    }

    sendSuccess(res, {
      message: `Imported ${createdCount} new section${createdCount !== 1 ? 's' : ''}${existingCount > 0 ? ` (${existingCount} already existed)` : ''}`,
      createdCount,
      existingCount,
      totalProcessed: uniqueCodes.length,
    }, 201);
  } catch (error) {
    logger.error('POST /admin/sections/bulk-import error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to bulk import sections');
  }
});

/**
 * PATCH /api/admin/sections/:id — Rename section code
 * Updates existing timetable slots with old code → new code, then re-syncs groups
 */
router.patch('/sections/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    const { code } = req.body;
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid section ID'); return; }
    if (typeof code !== 'string' || !code.trim()) { sendError(res, 400, 'MISSING_CODE', 'Section code is required'); return; }

    const section = await SectionCode.findById(id);
    if (!section) { sendError(res, 404, 'NOT_FOUND', 'Section not found'); return; }

    const oldCode = section.code;
    const newCode = code.trim().toUpperCase();

    if (oldCode === newCode) { sendSuccess(res, section); return; }

    // Check no duplicate in same org
    const dup = await SectionCode.findOne({
      organizationId: section.organizationId,
      code: newCode,
      _id: { $ne: new Types.ObjectId(id) },
    });
    if (dup) {
      sendError(res, 409, 'DUPLICATE', 'A section with that code already exists in this organization'); return;
    }

    section.code = newCode;
    await section.save();

    // Rename existing ClassGroups FIRST so syncStudentGroups preserves messages instead of deleting empty oldCode groups
    await ClassGroup.updateMany(
      { organizationId: section.organizationId, sectionCode: oldCode },
      { sectionCode: newCode }
    );

    // Update all StudentTimetable slots that use oldCode in this org
    const affectedTimetables = await StudentTimetable.find({
      organizationId: section.organizationId,
      'slots.sectionCode': oldCode,
    }).lean();

    for (const tt of affectedTimetables) {
      await StudentTimetable.updateOne(
        { _id: tt._id },
        {
          $set: {
            slots: (tt.slots as any[]).map((s: any) =>
              s.sectionCode === oldCode ? { ...s, sectionCode: newCode } : s
            ),
          },
        }
      );
    }

    if (affectedTimetables.length > 0) {
      await syncStudentGroups(affectedTimetables[0].userId.toString()).catch(() => { });
    }

    sendSuccess(res, section);
  } catch (error) {
    logger.error('PATCH /admin/sections/:id error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to rename section');
  }
});

/**
 * DELETE /api/admin/sections/:id
 * Removes slot from all timetables, re-syncs groups
 */
router.delete('/sections/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params['id']);
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid section ID'); return; }

    const section = await SectionCode.findById(id);
    if (!section) { sendError(res, 404, 'NOT_FOUND', 'Section not found'); return; }

    const { organizationId, code } = section;

    // Remove this slot from all timetables in the org
    const affectedTimetables = await StudentTimetable.find({
      organizationId,
      'slots.sectionCode': code,
    }).lean();

    for (const tt of affectedTimetables) {
      await StudentTimetable.updateOne(
        { _id: tt._id },
        { $pull: { slots: { sectionCode: code } } }
      );
      await syncStudentGroups(tt.userId.toString()).catch(() => { });
    }

    await SectionCode.deleteOne({ _id: new Types.ObjectId(id) });
    sendSuccess(res, { message: 'Section deleted and timetables updated' });
  } catch (error) {
    logger.error('DELETE /admin/sections/:id error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to delete section');
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// SEND NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/notifications/search-students?q=
 * Autocomplete / live search students by name or email
 */
router.get('/notifications/search-students', async (req: Request, res: Response): Promise<void> => {
  try {
    const q = String(req.query['q'] || '').trim();
    if (!q) {
      sendSuccess(res, []);
      return;
    }

    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [spaceEnabled, students] = await Promise.all([
      isGlobalSpaceEnabled(),
      User.find({
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE,
        $or: [{ fullName: regex }, { email: regex }],
      })
        .populate('organizationId', 'name')
        .select('_id fullName email profileImageUrl year organizationId')
        .limit(10)
        .lean(),
    ]);

    const formatted = students.map((s: any) => ({
      _id: s._id.toString(),
      id: s._id.toString(),
      fullName: s.fullName,
      email: s.email,
      profileImageUrl: s.profileImageUrl,
      year: s.year,
      organizationName: s.organizationId?.name || 'Unassigned',
      organizationId: s.organizationId?._id?.toString() || s.organizationId?.toString(),
      hasSpaceAccess: spaceEnabled,
    }));

    sendSuccess(res, formatted);
  } catch (error) {
    logger.error('GET /admin/notifications/search-students error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to search students');
  }
});

/**
 * GET /api/admin/notifications/recipient-count?targetType=&organizationId=&userId=
 * Preview recipient count before sending
 */
router.get('/notifications/recipient-count', async (req: Request, res: Response): Promise<void> => {
  try {
    const targetType = String(req.query['targetType'] || 'ALL_ORGANIZATIONS');
    const organizationId = req.query['organizationId'] ? String(req.query['organizationId']) : undefined;
    const userId = req.query['userId'] ? String(req.query['userId']) : undefined;

    if (targetType === 'USER') {
      if (!userId || !Types.ObjectId.isValid(userId)) {
        sendSuccess(res, { count: 0 });
        return;
      }
      const count = await User.countDocuments({
        _id: new Types.ObjectId(userId),
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE,
      });
      sendSuccess(res, { count });
      return;
    }

    if (targetType === 'ORGANIZATION') {
      if (!organizationId || !Types.ObjectId.isValid(organizationId)) {
        sendSuccess(res, { count: 0 });
        return;
      }
      const count = await User.countDocuments({
        organizationId: new Types.ObjectId(organizationId),
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE,
      });
      sendSuccess(res, { count });
      return;
    }

    // ALL_ORGANIZATIONS
    const count = await User.countDocuments({
      role: UserRole.STUDENT,
      accountStatus: AccountStatus.ACTIVE,
    });
    sendSuccess(res, { count });
  } catch (error) {
    logger.error('GET /admin/notifications/recipient-count error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to calculate recipient count');
  }
});

/**
 * POST /api/admin/notifications/send
 * Broadcast notification to all orgs, a specific org, or a specific student
 */
router.post('/notifications/send', async (req: Request, res: Response): Promise<void> => {
  try {
    const adminId = req.user?.id;
    if (!adminId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const { targetType, organizationId, userId, title, body, isSecurity } = req.body;

    if (typeof title !== 'string' || !title.trim() || typeof body !== 'string' || !body.trim()) {
      sendError(res, 400, 'MISSING_FIELDS', 'Title and message body are required');
      return;
    }
    if (title.trim().length > 120) {
      sendError(res, 400, 'TITLE_TOO_LONG', 'Title cannot exceed 120 characters');
      return;
    }
    if (body.trim().length > 500) {
      sendError(res, 400, 'BODY_TOO_LONG', 'Message body cannot exceed 500 characters');
      return;
    }

    if (!['ALL_ORGANIZATIONS', 'ORGANIZATION', 'USER'].includes(targetType)) {
      sendError(res, 400, 'INVALID_TARGET_TYPE', 'Target type must be ALL_ORGANIZATIONS, ORGANIZATION, or USER');
      return;
    }

    let recipients: Array<{ _id: Types.ObjectId; organizationId?: Types.ObjectId; fullName?: string; email?: string }> = [];
    let targetSummary = '';

    if (targetType === 'USER') {
      if (!userId || !Types.ObjectId.isValid(String(userId))) {
        sendError(res, 400, 'INVALID_USER_ID', 'Valid student userId is required');
        return;
      }
      const targetStudent = await User.findOne({
        _id: new Types.ObjectId(String(userId)),
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE,
      }).lean();

      if (!targetStudent) {
        sendError(res, 404, 'STUDENT_NOT_FOUND', 'Active student not found');
        return;
      }

      recipients = [{
        _id: targetStudent._id,
        organizationId: targetStudent.organizationId,
        fullName: targetStudent.fullName,
        email: targetStudent.email,
      }];
      targetSummary = `${targetStudent.fullName} (${targetStudent.email})`;
    } else if (targetType === 'ORGANIZATION') {
      if (!organizationId || !Types.ObjectId.isValid(String(organizationId))) {
        sendError(res, 400, 'INVALID_ORG_ID', 'Valid organizationId is required');
        return;
      }

      const org = await Organization.findById(organizationId).lean();
      if (!org) {
        sendError(res, 404, 'ORG_NOT_FOUND', 'Organization not found');
        return;
      }

      recipients = await User.find({
        organizationId: new Types.ObjectId(String(organizationId)),
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE,
      }).select('_id organizationId fullName email').lean();

      targetSummary = `${org.name}`;
    } else {
      // ALL_ORGANIZATIONS
      recipients = await User.find({
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE,
      }).select('_id organizationId fullName email').lean();

      const orgCount = await Organization.countDocuments();
      targetSummary = `All Organizations (${orgCount} registered)`;
    }

    if (recipients.length === 0) {
      sendError(res, 400, 'NO_RECIPIENTS', 'No active students found matching the selected target');
      return;
    }

    const notifType = isSecurity ? NotificationType.SECURITY_ALERT : NotificationType.ADMIN_ANNOUNCEMENT;
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    const isSec = Boolean(isSecurity);

    const notificationsDocs = recipients.map((r) => ({
      recipientId: r._id,
      organizationId: r.organizationId,
      type: notifType,
      title: trimmedTitle,
      body: trimmedBody,
      actorId: new Types.ObjectId(adminId),
      resourceType: 'AdminAnnouncement',
      isSecurity: isSec,
      isRead: false,
    }));

    const createdNotifications = await Notification.insertMany(notificationsDocs);

    // Real-time dispatch via WebSocket (single event name prevents double badge increments)
    const io = getIO();
    if (io) {
      recipients.forEach((r, idx) => {
        const notif = createdNotifications[idx] || createdNotifications[0];
        io.to(`user:${r._id.toString()}`).emit('notification:new', notif);
      });
    }

    // Save history log
    const log = await AdminNotificationLog.create({
      adminId: new Types.ObjectId(adminId),
      title: trimmedTitle,
      body: trimmedBody,
      targetType,
      organizationId: (targetType === 'ORGANIZATION' && organizationId) ? new Types.ObjectId(String(organizationId)) : undefined,
      targetUserId: (targetType === 'USER' && userId) ? new Types.ObjectId(String(userId)) : undefined,
      targetSummary,
      recipientCount: recipients.length,
      isSecurity: isSec,
    });

    sendSuccess(res, {
      message: `Successfully sent notification to ${recipients.length} student${recipients.length !== 1 ? 's' : ''}`,
      recipientCount: recipients.length,
      logId: log._id,
    }, 201);
  } catch (error) {
    logger.error('POST /admin/notifications/send error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to send notification');
  }
});

/**
 * GET /api/admin/notifications/history
 * Fetch past sent announcements log
 */
router.get('/notifications/history', async (req: Request, res: Response): Promise<void> => {
  try {
    const logs = await AdminNotificationLog.find({})
      .populate('adminId', 'fullName email')
      .populate('organizationId', 'name')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    sendSuccess(res, logs);
  } catch (error) {
    logger.error('GET /admin/notifications/history error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch notification history');
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// SPACE ACCESS MANAGEMENT (Global Enable / Disable for Everyone)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/space/settings
 * Returns whether Space access is globally enabled (defaults to true)
 */
router.get('/space/settings', async (_req: Request, res: Response): Promise<void> => {
  try {
    const spaceEnabled = await isGlobalSpaceEnabled();
    sendSuccess(res, { spaceEnabled });
  } catch (error) {
    logger.error('GET /admin/space/settings error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch Space settings');
  }
});

/**
 * PATCH /api/admin/space/toggle
 * Globally enable or disable Space access for everyone across all universities
 * Body: { enabled: boolean }
 */
router.patch('/space/toggle', async (req: Request, res: Response): Promise<void> => {
  try {
    const { enabled } = req.body;
    if (typeof enabled !== 'boolean') {
      sendError(res, 400, 'INVALID_BODY', 'enabled (boolean) is required');
      return;
    }

    const spaceEnabled = await setGlobalSpaceEnabled(enabled, req.user?.id);

    const io = getIO();
    if (io) {
      io.emit('space:access-updated', { hasAccess: spaceEnabled, globalEnabled: spaceEnabled });
    }

    sendSuccess(res, { spaceEnabled });
  } catch (error) {
    logger.error('PATCH /admin/space/toggle error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update Space access setting');
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// GLOBAL UI / ACCOUNT SETTINGS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/settings
 * Returns global UI settings (defaults: logoutPlacement = 'SETTINGS', mobileNavPlacement = 'BOTTOM', all dashboardStats enabled)
 */
router.get('/settings', async (_req: Request, res: Response): Promise<void> => {
  try {
    const { logoutPlacement, mobileNavPlacement, dashboardStats } = await getGlobalSystemSettings();
    sendSuccess(res, { logoutPlacement, mobileNavPlacement, dashboardStats });
  } catch (error) {
    logger.error('GET /admin/settings error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch settings');
  }
});

/**
 * PATCH /api/admin/settings/logout-placement
 * Control whether Sign Out button appears inside Settings ('SETTINGS') or outside in Sidebar ('SIDEBAR')
 * Body: { logoutPlacement: 'SETTINGS' | 'SIDEBAR' }
 */
router.patch('/settings/logout-placement', async (req: Request, res: Response): Promise<void> => {
  try {
    const { logoutPlacement } = req.body;
    if (logoutPlacement !== 'SETTINGS' && logoutPlacement !== 'SIDEBAR') {
      sendError(res, 400, 'INVALID_BODY', "logoutPlacement must be 'SETTINGS' or 'SIDEBAR'");
      return;
    }

    const saved = await setLogoutPlacement(logoutPlacement, req.user?.id);
    const { mobileNavPlacement, dashboardStats } = await getGlobalSystemSettings();

    const io = getIO();
    if (io) {
      io.emit('ui:settings-updated', { logoutPlacement: saved, mobileNavPlacement, dashboardStats });
    }

    sendSuccess(res, { logoutPlacement: saved, mobileNavPlacement, dashboardStats });
  } catch (error) {
    logger.error('PATCH /admin/settings/logout-placement error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update logout button placement');
  }
});

/**
 * PATCH /api/admin/settings/mobile-nav-placement
 * Control whether mobile navigation uses Instagram-style bottom bar ('BOTTOM') or classic left sidebar ('SIDEBAR')
 * Body: { mobileNavPlacement: 'BOTTOM' | 'SIDEBAR' }
 */
router.patch('/settings/mobile-nav-placement', async (req: Request, res: Response): Promise<void> => {
  try {
    const { mobileNavPlacement } = req.body;
    if (mobileNavPlacement !== 'BOTTOM' && mobileNavPlacement !== 'SIDEBAR') {
      sendError(res, 400, 'INVALID_BODY', "mobileNavPlacement must be 'BOTTOM' or 'SIDEBAR'");
      return;
    }

    const saved = await setMobileNavPlacement(mobileNavPlacement, req.user?.id);
    const { logoutPlacement, dashboardStats } = await getGlobalSystemSettings();

    const io = getIO();
    if (io) {
      io.emit('ui:settings-updated', { logoutPlacement, mobileNavPlacement: saved, dashboardStats });
    }

    sendSuccess(res, { logoutPlacement, mobileNavPlacement: saved, dashboardStats });
  } catch (error) {
    logger.error('PATCH /admin/settings/mobile-nav-placement error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update mobile navigation placement');
  }
});

/**
 * PATCH /api/admin/settings/dashboard-stats
 * Enable/disable student Dashboard stat cards separately for desktop (laptop) and mobile (phone).
 * Body: { desktop?: { classGroups?, todaysClasses?, myYear? }, mobile?: { classGroups?, todaysClasses?, myYear? } }
 */
router.patch('/settings/dashboard-stats', async (req: Request, res: Response): Promise<void> => {
  try {
    const body = req.body ?? {};
    const validKeys = ['classGroups', 'todaysClasses', 'myYear'] as const;
    const patch: { desktop?: Record<string, boolean>; mobile?: Record<string, boolean> } = {};
    let hasValidUpdate = false;

    for (const device of ['desktop', 'mobile'] as const) {
      const section = body[device];
      if (section === undefined) continue;
      if (!section || typeof section !== 'object' || Array.isArray(section)) {
        sendError(res, 400, 'INVALID_BODY', `${device} must be an object`);
        return;
      }
      const next: Record<string, boolean> = {};
      for (const k of validKeys) {
        if (k in section) {
          if (typeof section[k] !== 'boolean') {
            sendError(res, 400, 'INVALID_BODY', `${device}.${k} must be a boolean`);
            return;
          }
          next[k] = section[k];
          hasValidUpdate = true;
        }
      }
      if (Object.keys(next).length > 0) {
        patch[device] = next;
      }
    }

    if (!hasValidUpdate) {
      sendError(res, 400, 'INVALID_BODY', 'At least one boolean toggle in desktop or mobile is required');
      return;
    }

    const dashboardStats = await updateDashboardStats(patch, req.user?.id);
    const { logoutPlacement, mobileNavPlacement } = await getGlobalSystemSettings();

    const io = getIO();
    if (io) {
      io.emit('ui:settings-updated', { logoutPlacement, mobileNavPlacement, dashboardStats });
    }

    sendSuccess(res, { logoutPlacement, mobileNavPlacement, dashboardStats });
  } catch (error) {
    logger.error('PATCH /admin/settings/dashboard-stats error', { error });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update dashboard stat visibility');
  }
});

export default router;
