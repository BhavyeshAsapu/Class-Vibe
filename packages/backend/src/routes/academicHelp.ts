import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate } from '../middleware/auth';
import { generalRateLimit, academicHelpRateLimit } from '../middleware/rateLimiter';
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

    // 2. Broadcast requests in same org & year that match timetable slots or are open (exclude ones I rejected)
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
          rejectedBy: { $ne: new Types.ObjectId(userId) },
          organizationId: new Types.ObjectId(orgId),
          year: studentYear,
          $or: slotOr,
        });
      }

      // Open broadcast requests without specific slot restrictions
      incomingConditions.push({
        targetUserId: { $exists: false },
        requesterId: { $ne: new Types.ObjectId(userId) },
        rejectedBy: { $ne: new Types.ObjectId(userId) },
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
        .limit(100)
        .lean(),
      AcademicHelpRequest.find({ requesterId: new Types.ObjectId(userId) })
        .populate('requesterId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
        .populate('targetUserId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
        .sort({ createdAt: -1 })
        .limit(100)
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
router.post('/', academicHelpRateLimit, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;
    if (!userId || !orgId) { sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required'); return; }

    const me = await User.findById(userId).lean();
    if (!me) { sendError(res, 404, 'USER_NOT_FOUND', 'User not found'); return; }

    const studentYear = me.year ?? me.currentYear;
    if (!studentYear) { sendError(res, 400, 'NO_YEAR', 'Your account has no year set'); return; }

    const { subject, topic, message, targetUserId, day, period, sectionCode } = req.body;

    if (
      typeof subject !== 'string' || !subject.trim() ||
      typeof topic !== 'string' || !topic.trim() ||
      typeof message !== 'string' || !message.trim()
    ) {
      sendError(res, 400, 'MISSING_FIELDS', 'subject, topic, and message are required');
      return;
    }

    if (subject.trim().length > 200 || topic.trim().length > 200 || message.trim().length > 2000) {
      sendError(res, 400, 'FIELD_TOO_LONG', 'One or more fields exceed maximum allowed length');
      return;
    }

    const parsedPeriod = period !== undefined && period !== '' && period !== null ? Number(period) : undefined;
    if (parsedPeriod !== undefined && (!Number.isInteger(parsedPeriod) || parsedPeriod < 1 || parsedPeriod > 12)) {
      sendError(res, 400, 'INVALID_PERIOD', 'Period must be an integer between 1 and 12');
      return;
    }

    let resolvedTargetUserId: Types.ObjectId | undefined;

    if (targetUserId) {
      if (typeof targetUserId !== 'string' || !Types.ObjectId.isValid(targetUserId)) {
        sendError(res, 400, 'INVALID_TARGET', 'Invalid targetUserId');
        return;
      }

      if (targetUserId === userId) {
        sendError(res, 400, 'INVALID_TARGET', 'You cannot send a help request to yourself');
        return;
      }

      const target = await User.findById(targetUserId).lean();
      if (!target || target.accountStatus !== AccountStatus.ACTIVE) {
        sendError(res, 404, 'TARGET_NOT_FOUND', 'Target user not found');
        return;
      }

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

    const normalizedDay = typeof day === 'string' && day.trim() ? normalizeDay(day.trim()) : undefined;
    const normalizedSection = typeof sectionCode === 'string' && sectionCode.trim()
      ? sectionCode.trim().toUpperCase()
      : undefined;

    const helpRequest = await AcademicHelpRequest.create({
      requesterId: new Types.ObjectId(userId),
      organizationId: new Types.ObjectId(orgId),
      year: studentYear,
      targetUserId: resolvedTargetUserId,
      subject: subject.trim(),
      topic: topic.trim(),
      message: message.trim(),
      day: normalizedDay,
      period: parsedPeriod,
      sectionCode: normalizedSection,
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

    const helpRequest = await AcademicHelpRequest.findById(id).lean();
    if (!helpRequest) { sendError(res, 404, 'NOT_FOUND', 'Request not found'); return; }

    const userObjectId = new Types.ObjectId(userId);
    let updatedDoc: any = null;

    // If targeted to a specific user: only that user can respond
    if (helpRequest.targetUserId) {
      if (helpRequest.targetUserId.toString() !== userId) {
        sendError(res, 403, 'FORBIDDEN', 'Only the designated recipient can respond to this request');
        return;
      }
      updatedDoc = await AcademicHelpRequest.findOneAndUpdate(
        { _id: id, status: AcademicHelpStatus.PENDING, targetUserId: userObjectId },
        {
          $set: {
            status: action === 'ACCEPT' ? AcademicHelpStatus.ACCEPTED : AcademicHelpStatus.REJECTED,
            respondedAt: new Date(),
            ...(action === 'ACCEPT' ? { requesterSeenAt: undefined } : {}),
          },
        },
        { new: true }
      );
      if (!updatedDoc) {
        sendError(res, 400, 'ALREADY_RESOLVED', 'This request has already been resolved');
        return;
      }
    } else {
      // Broadcast request: verify requester != responder, matching org/year, and timetable slot
      if (helpRequest.requesterId.toString() === userId) {
        sendError(res, 400, 'CANNOT_ACCEPT_OWN', 'You cannot respond to your own request');
        return;
      }

      const responder = await User.findById(userId).lean();
      const responderYear = responder?.year ?? responder?.currentYear;
      if (
        !responder ||
        responder.accountStatus !== AccountStatus.ACTIVE ||
        !responder.organizationId ||
        responder.organizationId.toString() !== helpRequest.organizationId.toString() ||
        responderYear !== helpRequest.year
      ) {
        sendError(res, 403, 'FORBIDDEN', 'You are not eligible to respond to this request');
        return;
      }

      if (helpRequest.day || helpRequest.period || helpRequest.sectionCode) {
        const slotMatch: Record<string, unknown> = {};
        if (helpRequest.day) slotMatch.day = helpRequest.day;
        if (helpRequest.period) slotMatch.period = helpRequest.period;
        if (helpRequest.sectionCode) slotMatch.sectionCode = helpRequest.sectionCode;
        const hasSlot = await StudentTimetable.exists({
          userId: userObjectId,
          organizationId: helpRequest.organizationId,
          year: helpRequest.year,
          slots: { $elemMatch: slotMatch },
        });
        if (!hasSlot) {
          sendError(res, 403, 'FORBIDDEN', 'This request is scoped to classmates in a different timetable slot');
          return;
        }
      }

      if (action === 'REJECT') {
        // Per-user dismissal so other classmates still see the broadcast request
        updatedDoc = await AcademicHelpRequest.findOneAndUpdate(
          { _id: id, status: AcademicHelpStatus.PENDING, targetUserId: { $exists: false } },
          { $addToSet: { rejectedBy: userObjectId } },
          { new: true }
        );
        if (!updatedDoc) {
          sendError(res, 400, 'ALREADY_RESOLVED', 'This request has already been resolved');
          return;
        }
        sendSuccess(res, { dismissed: true, _id: id });
        return;
      }

      // Atomic accept binds targetUserId to the first accepting classmate
      updatedDoc = await AcademicHelpRequest.findOneAndUpdate(
        { _id: id, status: AcademicHelpStatus.PENDING, targetUserId: { $exists: false } },
        {
          $set: {
            targetUserId: userObjectId,
            status: AcademicHelpStatus.ACCEPTED,
            respondedAt: new Date(),
            requesterSeenAt: undefined,
          },
        },
        { new: true }
      );
      if (!updatedDoc) {
        sendError(res, 400, 'ALREADY_RESOLVED', 'This request has already been accepted or resolved');
        return;
      }
    }

    // Notify requester (keep Academic Help on academic-help socket channel; do NOT emit duplicate bell events)
    const notifType = action === 'ACCEPT'
      ? NotificationType.ACADEMIC_HELP_ACCEPTED
      : NotificationType.ACADEMIC_HELP_REJECTED;

    const me = await User.findById(userId).lean();

    await Notification.create({
      recipientId: updatedDoc.requesterId,
      organizationId: updatedDoc.organizationId,
      type: notifType,
      title: action === 'ACCEPT' ? 'Help Request Accepted' : 'Help Request Rejected',
      body: `${me?.fullName ?? 'A classmate'} has ${action.toLowerCase()}ed your academic help request for "${updatedDoc.subject}"`,
      actorId: userObjectId,
      resourceType: 'AcademicHelpRequest',
      resourceId: updatedDoc._id,
    }).catch(() => null);

    const updated = await AcademicHelpRequest.findById(updatedDoc._id)
      .populate('requesterId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .populate('targetUserId', 'fullName email profileImageUrl year currentYear bio isOnline helpKarma helpfulCount')
      .lean();

    if (updatedDoc.requesterId) {
      const requesterRoom = `user:${updatedDoc.requesterId.toString()}`;
      getIO()?.to(requesterRoom).emit('academic-help:updated', updated);
      if (action === 'ACCEPT') {
        getIO()?.to(requesterRoom).emit('academic-help:accepted', updated);
      }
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

    const rating = req.body?.rating === 'VERY_HELPFUL' ? 'VERY_HELPFUL' : 'HELPFUL';
    const karmaGain = rating === 'VERY_HELPFUL' ? 15 : 10;

    // Atomically mark resolved so concurrent requests cannot double-award karma
    const existing = await AcademicHelpRequest.findById(id).select('requesterId status isResolved').lean();
    if (!existing) { sendError(res, 404, 'NOT_FOUND', 'Request not found'); return; }
    if (existing.requesterId.toString() !== userId) {
      sendError(res, 403, 'FORBIDDEN', 'Only the requester can mark this request as resolved');
      return;
    }
    if (existing.status !== AcademicHelpStatus.ACCEPTED) {
      sendError(res, 400, 'NOT_ACCEPTED', 'Only accepted requests can be marked as resolved');
      return;
    }

    const helpRequest = await AcademicHelpRequest.findOneAndUpdate(
      {
        _id: id,
        requesterId: new Types.ObjectId(userId),
        status: AcademicHelpStatus.ACCEPTED,
        isResolved: { $ne: true },
      },
      { $set: { isResolved: true, resolvedAt: new Date(), rating } },
      { new: true }
    );

    if (!helpRequest) {
      sendError(res, 400, 'ALREADY_RESOLVED', 'This request has already been marked as resolved');
      return;
    }

    // Award karma to helper (targetUserId) — never self
    if (helpRequest.targetUserId && helpRequest.targetUserId.toString() !== userId) {
      await User.findByIdAndUpdate(
        helpRequest.targetUserId,
        {
          $inc: { helpKarma: karmaGain, helpfulCount: 1 },
        },
        { new: true }
      );

      const me = await User.findById(userId).lean();

      // Persist Academic Help notification (channel: academic-help:updated, not general bell)
      await Notification.create({
        recipientId: helpRequest.targetUserId,
        organizationId: helpRequest.organizationId,
        type: NotificationType.ACADEMIC_HELP_ACCEPTED,
        title: 'Help Marked Resolved ⭐',
        body: `${me?.fullName ?? 'A classmate'} marked your help on "${helpRequest.subject}" as ${rating.toLowerCase().replace('_', ' ')}! (+${karmaGain} Karma)`,
        actorId: new Types.ObjectId(userId),
        resourceType: 'AcademicHelpRequest',
        resourceId: helpRequest._id,
      }).catch(() => null);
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

    if (helpRequest.targetUserId) {
      getIO()?.to(`user:${helpRequest.targetUserId.toString()}`).emit('academic-help:updated', { _id: id, status: AcademicHelpStatus.CANCELLED });
    }
    getIO()?.to(`user:${userId}`).emit('academic-help:updated', { _id: id, status: AcademicHelpStatus.CANCELLED });

    sendSuccess(res, { message: 'Request cancelled' });
  } catch (error) {
    logger.error('DELETE /academic-help/:id error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to cancel academic help request');
  }
});

export default router;
