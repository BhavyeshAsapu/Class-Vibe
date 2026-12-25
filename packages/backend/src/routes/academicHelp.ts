import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate } from '../middleware/auth';
import { generalRateLimit } from '../middleware/rateLimiter';
import { AcademicHelpRequest } from '../models/AcademicHelpRequest';
import { StudentTimetable } from '../models/StudentTimetable';
import { User } from '../models/User';
import { Notification } from '../models/Notification';
import { AcademicHelpStatus, AccountStatus, NotificationType } from '../types/index';
import { sendSuccess, sendError } from '../utils/response';
import { logger } from '../config/logger';
import { getIO } from '../websocket/socketServer';

/** Normalize day to full name (matches what timetable stores) */
function normalizeDay(day: string): string {
  const abbrevMap: Record<string, string> = {
    MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday',
    FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday',
  };
  const upper = day.toUpperCase();
  return abbrevMap[upper] ?? (day.charAt(0).toUpperCase() + day.slice(1).toLowerCase());
}

const router = Router();
router.use(authenticate);
router.use(generalRateLimit);

/**
 * GET /api/academic-help/students?day=&period=&sectionCode=
 * Find classmates in same org and year with optional timetable slot filters
 */
router.get('/students', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;

    if (!userId || !orgId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const me = await User.findById(userId).lean();
    if (!me) { sendError(res, 404, 'USER_NOT_FOUND', 'User not found'); return; }

    const studentYear = me.year ?? me.currentYear;
    if (!studentYear) { sendError(res, 400, 'NO_YEAR', 'Your account has no year set'); return; }

    const { day, period, sectionCode } = req.query;

    const elemMatch: Record<string, unknown> = {};
    if (day && String(day).trim()) {
      elemMatch.day = normalizeDay(String(day).trim());
    }
    if (period && Number(period)) {
      elemMatch.period = Number(period);
    }
    if (sectionCode && String(sectionCode).trim()) {
      elemMatch.sectionCode = String(sectionCode).trim().toUpperCase();
    }

    const timetableFilter: Record<string, unknown> = {
      organizationId: new Types.ObjectId(orgId),
      year: studentYear,
    };

    if (Object.keys(elemMatch).length > 0) {
      timetableFilter.slots = { $elemMatch: elemMatch };
    }

    const matchingTimetables = await StudentTimetable.find(timetableFilter)
      .select('userId')
      .lean();

    const classmates = matchingTimetables
      .map((t) => t.userId.toString())
      .filter((id) => id !== userId);

    if (classmates.length === 0) {
      sendSuccess(res, []);
      return;
    }

    const users = await User.find({
      _id: { $in: classmates.map((id) => new Types.ObjectId(id)) },
      accountStatus: AccountStatus.ACTIVE,
    })
      .select('_id fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .sort({ fullName: 1 })
      .lean();

    sendSuccess(res, users);
  } catch (error) {
    logger.error('GET /academic-help/students error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch students');
  }
});

/**
 * GET /api/academic-help
 * Get all requests relevant to current user:
 * - Direct incoming requests
 * - Matching broadcast incoming requests from same org/year/slot
 * - Sent requests
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const me = await User.findById(userId).lean();
    const studentYear = me?.year ?? me?.currentYear;

    const myTimetable = await StudentTimetable.findOne({
      userId: new Types.ObjectId(userId),
    }).lean();

    const mySlots = myTimetable?.slots ?? [];

    // Incoming conditions:
    // 1. Directly targeted to me
    const incomingConditions: any[] = [
      { targetUserId: new Types.ObjectId(userId) },
    ];

    // 2. Broadcast requests in same org & year that match timetable slots or are open
    if (orgId && studentYear) {
      if (mySlots.length > 0) {
        const slotOr = mySlots.map((s) => ({
          day: s.day,
          period: s.period,
          sectionCode: s.sectionCode,
        }));

        incomingConditions.push({
          targetUserId: { $exists: false },
          requesterId: { $ne: new Types.ObjectId(userId) },
          organizationId: new Types.ObjectId(orgId),
          year: studentYear,
          $or: slotOr,
        });
      }

      // Open broadcast requests without specific slot restrictions
      incomingConditions.push({
        targetUserId: { $exists: false },
        requesterId: { $ne: new Types.ObjectId(userId) },
        organizationId: new Types.ObjectId(orgId),
        year: studentYear,
        day: { $exists: false },
        period: { $exists: false },
        sectionCode: { $exists: false },
      });
    }

    const [incoming, sent] = await Promise.all([
      AcademicHelpRequest.find({ $or: incomingConditions })
        .populate('requesterId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
        .populate('targetUserId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
        .sort({ createdAt: -1 })
        .lean(),
      AcademicHelpRequest.find({ requesterId: new Types.ObjectId(userId) })
        .populate('requesterId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
        .populate('targetUserId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    // Merge + deduplicate
    const seen = new Set<string>();
    const merged = [...incoming, ...sent].filter((r) => {
      const id = (r._id as Types.ObjectId).toString();
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).sort((a, b) => new Date(b.createdAt as Date).getTime() - new Date(a.createdAt as Date).getTime());

    sendSuccess(res, merged);
  } catch (error) {
    logger.error('GET /academic-help error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch academic help requests');
  }
});

/**
 * POST /api/academic-help
 * Create a new academic help request
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;
    if (!userId || !orgId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const me = await User.findById(userId).lean();
    if (!me) { sendError(res, 404, 'USER_NOT_FOUND', 'User not found'); return; }

    const studentYear = me.year ?? me.currentYear;
    if (!studentYear) { sendError(res, 400, 'NO_YEAR', 'Your account has no year set'); return; }

    const { subject, topic, message, targetUserId, day, period, sectionCode } = req.body;

    if (!subject?.trim() || !topic?.trim() || !message?.trim()) {
      sendError(res, 400, 'MISSING_FIELDS', 'subject, topic, and message are required');
      return;
    }

    let resolvedTargetUserId: Types.ObjectId | undefined;

    if (targetUserId) {
      if (!Types.ObjectId.isValid(targetUserId)) {
        sendError(res, 400, 'INVALID_TARGET', 'Invalid targetUserId');
        return;
      }

      const target = await User.findById(targetUserId).lean();
      if (!target) { sendError(res, 404, 'TARGET_NOT_FOUND', 'Target user not found'); return; }

      const targetYear = target.year ?? target.currentYear;
      if (
        !target.organizationId ||
        target.organizationId.toString() !== orgId ||
        targetYear !== studentYear
      ) {
        sendError(res, 400, 'INVALID_TARGET', 'Target user must be in the same organization and year');
        return;
      }

      resolvedTargetUserId = new Types.ObjectId(targetUserId);
    }

    const helpRequest = await AcademicHelpRequest.create({
      requesterId: new Types.ObjectId(userId),
      organizationId: new Types.ObjectId(orgId),
      year: studentYear,
      targetUserId: resolvedTargetUserId,
      subject: subject.trim(),
      topic: topic.trim(),
      message: message.trim(),
      day: day ? normalizeDay(String(day).trim()) : undefined,
      period: period ? Number(period) : undefined,
      sectionCode: sectionCode ? String(sectionCode).trim().toUpperCase() : undefined,
      status: AcademicHelpStatus.PENDING,
    });

    let broadcastClassmateIds: Types.ObjectId[] = [];

    // Create notification
    if (resolvedTargetUserId) {
      await Notification.create({
        recipientId: resolvedTargetUserId,
        organizationId: new Types.ObjectId(orgId),
        type: NotificationType.ACADEMIC_HELP_REQUEST,
        title: 'New Academic Help Request',
        body: `${me.fullName} needs help with ${subject.trim()}: ${topic.trim()}`,
        actorId: new Types.ObjectId(userId),
        resourceType: 'AcademicHelpRequest',
        resourceId: helpRequest._id,
      }).catch(() => {});
    } else {
      // Broadcast to matching classmates in same org + year
      const elemMatch: Record<string, unknown> = {};
      if (day) elemMatch.day = normalizeDay(String(day).trim());
      if (period) elemMatch.period = Number(period);
      if (sectionCode) elemMatch.sectionCode = String(sectionCode).trim().toUpperCase();

      const timetableFilter: Record<string, unknown> = {
        organizationId: new Types.ObjectId(orgId),
        year: studentYear,
      };
      if (Object.keys(elemMatch).length > 0) {
        timetableFilter.slots = { $elemMatch: elemMatch };
      }

      const matchingTimetables = await StudentTimetable.find(timetableFilter)
        .select('userId')
        .lean();

      broadcastClassmateIds = matchingTimetables
        .map((t) => t.userId)
        .filter((id) => id.toString() !== userId);

      if (broadcastClassmateIds.length > 0) {
        const notifications = broadcastClassmateIds.map((recipientId) => ({
          recipientId,
          organizationId: new Types.ObjectId(orgId),
          type: NotificationType.ACADEMIC_HELP_REQUEST,
          title: 'Academic Help Request from Classmate',
          body: `${me.fullName} needs help with ${subject.trim()}: ${topic.trim()}`,
          actorId: new Types.ObjectId(userId),
          resourceType: 'AcademicHelpRequest',
          resourceId: helpRequest._id,
        }));
        await Notification.insertMany(notifications).catch(() => {});
      }
    }

    const populated = await AcademicHelpRequest.findById(helpRequest._id)
      .populate('requesterId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .populate('targetUserId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .lean();

    // Notify recipient(s) in real-time
    if (resolvedTargetUserId) {
      getIO()?.to(`user:${resolvedTargetUserId.toString()}`).emit('academic-help:updated', populated);
    } else if (broadcastClassmateIds.length > 0) {
      broadcastClassmateIds.forEach((cId) => {
        getIO()?.to(`user:${cId.toString()}`).emit('academic-help:updated', populated);
      });
    }

    sendSuccess(res, populated, 201);
  } catch (error) {
    logger.error('POST /academic-help error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to create academic help request');
  }
});

/**
 * PATCH /api/academic-help/seen-sent
 * Mark accepted sent requests as seen by the requester
 * Body: { id?: string }
 */
router.patch('/seen-sent', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const { id } = req.body;
    const filter: any = {
      requesterId: new Types.ObjectId(userId),
      status: AcademicHelpStatus.ACCEPTED,
    };

    if (id && Types.ObjectId.isValid(id)) {
      filter._id = new Types.ObjectId(id);
    }

    await AcademicHelpRequest.updateMany(filter, { requesterSeenAt: new Date() });
    sendSuccess(res, { message: 'Marked accepted sent requests as seen' });
  } catch (error) {
    logger.error('PATCH /academic-help/seen-sent error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to mark requests as seen');
  }
});

/**
 * PATCH /api/academic-help/:id
 * Accept or reject a request
 * Body: { action: 'ACCEPT' | 'REJECT' }
 */
router.patch('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const id = String(req.params['id']);
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid request ID'); return; }

    const { action } = req.body;
    if (!action || !['ACCEPT', 'REJECT'].includes(action)) {
      sendError(res, 400, 'INVALID_ACTION', 'action must be ACCEPT or REJECT');
      return;
    }

    const helpRequest = await AcademicHelpRequest.findById(id);
    if (!helpRequest) { sendError(res, 404, 'NOT_FOUND', 'Request not found'); return; }

    // If targeted to a specific user: only that user can respond
    if (helpRequest.targetUserId) {
      if (helpRequest.targetUserId.toString() !== userId) {
        sendError(res, 403, 'FORBIDDEN', 'Only the designated recipient can respond to this request');
        return;
      }
    } else {
      // Broadcast request: requester cannot accept their own request
      if (helpRequest.requesterId.toString() === userId) {
        sendError(res, 400, 'CANNOT_ACCEPT_OWN', 'You cannot accept your own request');
        return;
      }
      // If accepted, bind targetUserId to this accepting student
      if (action === 'ACCEPT') {
        helpRequest.targetUserId = new Types.ObjectId(userId);
      }
    }

    if (helpRequest.status !== AcademicHelpStatus.PENDING) {
      sendError(res, 400, 'ALREADY_RESOLVED', 'This request has already been resolved');
      return;
    }

    helpRequest.status = action === 'ACCEPT' ? AcademicHelpStatus.ACCEPTED : AcademicHelpStatus.REJECTED;
    helpRequest.respondedAt = new Date();
    if (action === 'ACCEPT') {
      helpRequest.requesterSeenAt = undefined;
    }
    await helpRequest.save();

    // Notify requester
    const notifType = action === 'ACCEPT'
      ? NotificationType.ACADEMIC_HELP_ACCEPTED
      : NotificationType.ACADEMIC_HELP_REJECTED;

    const me = await User.findById(userId).lean();

    const notif = await Notification.create({
      recipientId: helpRequest.requesterId,
      organizationId: helpRequest.organizationId,
      type: notifType,
      title: action === 'ACCEPT' ? 'Help Request Accepted' : 'Help Request Rejected',
      body: `${me?.fullName ?? 'A classmate'} has ${action.toLowerCase()}ed your academic help request for "${helpRequest.subject}"`,
      actorId: new Types.ObjectId(userId),
      resourceType: 'AcademicHelpRequest',
      resourceId: helpRequest._id,
    }).catch(() => null);

    const updated = await AcademicHelpRequest.findById(helpRequest._id)
      .populate('requesterId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .populate('targetUserId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .lean();

    // Push real-time notification & updates to requester
    if (helpRequest.requesterId) {
      const requesterRoom = `user:${helpRequest.requesterId.toString()}`;
      if (notif) {
        getIO()?.to(requesterRoom).emit('notification', notif);
        getIO()?.to(requesterRoom).emit('notification:new', notif);
      }
      getIO()?.to(requesterRoom).emit('academic-help:updated', updated);
      getIO()?.to(requesterRoom).emit('academic-help:accepted', updated);
    }

    sendSuccess(res, updated);
  } catch (error) {
    logger.error('PATCH /academic-help/:id error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update academic help request');
  }
});

/**
 * PATCH /api/academic-help/:id/resolve
 * Requester marks an accepted help request as resolved and awards karma to the helper
 * Body: { rating?: 'HELPFUL' | 'VERY_HELPFUL' }
 */
router.patch('/:id/resolve', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const id = String(req.params['id']);
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid request ID'); return; }

    const helpRequest = await AcademicHelpRequest.findById(id);
    if (!helpRequest) { sendError(res, 404, 'NOT_FOUND', 'Request not found'); return; }

    if (helpRequest.requesterId.toString() !== userId) {
      sendError(res, 403, 'FORBIDDEN', 'Only the requester can mark this request as resolved');
      return;
    }

    if (helpRequest.status !== AcademicHelpStatus.ACCEPTED) {
      sendError(res, 400, 'NOT_ACCEPTED', 'Only accepted requests can be marked as resolved');
      return;
    }

    if (helpRequest.isResolved) {
      sendError(res, 400, 'ALREADY_RESOLVED', 'This request has already been marked as resolved');
      return;
    }

    const rating = req.body?.rating === 'VERY_HELPFUL' ? 'VERY_HELPFUL' : 'HELPFUL';
    const karmaGain = rating === 'VERY_HELPFUL' ? 15 : 10;

    helpRequest.isResolved = true;
    helpRequest.resolvedAt = new Date();
    helpRequest.rating = rating;
    await helpRequest.save();

    // Award karma to helper (targetUserId)
    let helper = null;
    if (helpRequest.targetUserId) {
      helper = await User.findByIdAndUpdate(
        helpRequest.targetUserId,
        {
          $inc: { helpKarma: karmaGain, helpfulCount: 1 },
        },
        { new: true }
      );

      const me = await User.findById(userId).lean();

      // Notify the helper
      const notif = await Notification.create({
        recipientId: helpRequest.targetUserId,
        organizationId: helpRequest.organizationId,
        type: NotificationType.ACADEMIC_HELP_ACCEPTED,
        title: 'Help Marked Resolved ⭐',
        body: `${me?.fullName ?? 'A classmate'} marked your help on "${helpRequest.subject}" as ${rating.toLowerCase().replace('_', ' ')}! (+${karmaGain} Karma)`,
        actorId: new Types.ObjectId(userId),
        resourceType: 'AcademicHelpRequest',
        resourceId: helpRequest._id,
      }).catch(() => null);

      if (notif) {
        const helperRoom = `user:${helpRequest.targetUserId.toString()}`;
        getIO()?.to(helperRoom).emit('notification', notif);
        getIO()?.to(helperRoom).emit('notification:new', notif);
      }
    }

    const updated = await AcademicHelpRequest.findById(helpRequest._id)
      .populate('requesterId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .populate('targetUserId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .lean();

    // Broadcast update to both parties
    if (helpRequest.targetUserId) {
      getIO()?.to(`user:${helpRequest.targetUserId.toString()}`).emit('academic-help:updated', updated);
    }
    getIO()?.to(`user:${userId}`).emit('academic-help:updated', updated);

    sendSuccess(res, {
      request: updated,
      karmaAwarded: karmaGain,
      message: `Help marked as resolved! Awarded ${karmaGain} Karma to your peer.`,
    });
  } catch (error) {
    logger.error('PATCH /academic-help/:id/resolve error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to mark request as resolved');
  }
});

/**
 * DELETE /api/academic-help/:id
 * Cancel a request — only the requester can cancel
 */
router.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const id = String(req.params['id']);
    if (!userId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }
    if (!Types.ObjectId.isValid(id)) { sendError(res, 400, 'INVALID_ID', 'Invalid request ID'); return; }

    const helpRequest = await AcademicHelpRequest.findById(id);
    if (!helpRequest) { sendError(res, 404, 'NOT_FOUND', 'Request not found'); return; }

    if (helpRequest.requesterId.toString() !== userId) {
      sendError(res, 403, 'FORBIDDEN', 'Only the requester can cancel this request');
      return;
    }

    if (helpRequest.status !== AcademicHelpStatus.PENDING) {
      sendError(res, 400, 'CANNOT_CANCEL', 'Only pending requests can be cancelled');
      return;
    }

    helpRequest.status = AcademicHelpStatus.CANCELLED;
    await helpRequest.save();

    sendSuccess(res, { message: 'Request cancelled' });
  } catch (error) {
    logger.error('DELETE /academic-help/:id error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to cancel academic help request');
  }
});

export default router;
