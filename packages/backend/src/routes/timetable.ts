import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { authenticate } from '../middleware/auth';
import { generalRateLimit } from '../middleware/rateLimiter';
import { StudentTimetable } from '../models/StudentTimetable';
import { SectionCode } from '../models/SectionCode';
import { User } from '../models/User';
import { syncStudentGroups } from '../services/groupService';
import { sendSuccess, sendError } from '../utils/response';
import { logger } from '../config/logger';

const router = Router();
router.use(authenticate);
router.use(generalRateLimit);

const VALID_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/** Normalize day to full name (case-insensitive for full names & 3-letter abbrevs) */
function normalizeDay(day: string): string {
  const abbrevMap: Record<string, string> = {
    MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday',
    FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday',
  };
  const trimmed = day.trim();
  const upper = trimmed.toUpperCase();
  return abbrevMap[upper] ?? (trimmed ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase() : '');
}

/**
 * GET /api/timetable/sections
 * Return all active section codes for the student's organization
 */
router.get('/sections', async (req: Request, res: Response): Promise<void> => {
  try {
    const orgId = req.user?.organizationId;
    if (!orgId) {
      sendError(res, 400, 'NO_ORG', 'No organization assigned to your account');
      return;
    }

    const sections = await SectionCode.find({
      organizationId: new Types.ObjectId(orgId),
      isActive: true,
    })
      .sort({ code: 1 })
      .lean();

    sendSuccess(res, sections);
  } catch (error) {
    logger.error('GET /timetable/sections error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch section codes');
  }
});

/**
 * GET /api/timetable
 * Get the authenticated student's timetable
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const timetable = await StudentTimetable.findOne({
      userId: new Types.ObjectId(userId),
    }).lean();

    sendSuccess(res, timetable ?? { slots: [] });
  } catch (error) {
    logger.error('GET /timetable error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to fetch timetable');
  }
});

/**
 * PATCH /api/timetable/slot-subject
 * Update or clear a student's own personal subject label for one existing timetable slot.
 * Does NOT affect class groups or other students.
 * Body: { day, period, subjectName }
 */
router.patch('/slot-subject', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const { day: rawDay, period: rawPeriod, subjectName } = req.body ?? {};
    const day = typeof rawDay === 'string' ? normalizeDay(rawDay) : '';
    const period = Number(rawPeriod);

    if (!day || !VALID_DAYS.includes(day)) {
      sendError(res, 400, 'INVALID_DAY', 'day must be one of Monday-Sunday (or MON-SUN)');
      return;
    }
    if (!Number.isInteger(period) || period < 1 || period > 12) {
      sendError(res, 400, 'INVALID_PERIOD', 'period must be an integer between 1 and 12');
      return;
    }
    if (typeof subjectName !== 'string') {
      sendError(res, 400, 'INVALID_SUBJECT', 'subjectName must be a string');
      return;
    }

    const cleanSubject = subjectName.trim();
    if (cleanSubject.length > 60) {
      sendError(res, 400, 'SUBJECT_TOO_LONG', 'Subject name cannot exceed 60 characters');
      return;
    }

    const updateOp = cleanSubject
      ? { $set: { 'slots.$.subjectName': cleanSubject } }
      : { $unset: { 'slots.$.subjectName': 1 } };

    const timetable = await StudentTimetable.findOneAndUpdate(
      {
        userId: new Types.ObjectId(userId),
        slots: { $elemMatch: { day, period } },
      },
      updateOp,
      { new: true }
    ).lean();

    if (!timetable) {
      sendError(res, 404, 'SLOT_NOT_FOUND', 'Timetable slot not found');
      return;
    }

    sendSuccess(res, timetable);
  } catch (error) {
    logger.error('PATCH /timetable/slot-subject error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to update subject name');
  }
});

/**
 * POST /api/timetable
 * Save / replace the full timetable
 * Body: { slots: [{ day, period, sectionCode, subjectName? }] }
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const orgId = req.user?.organizationId;

    if (!userId || !orgId) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    const { slots } = req.body;
    if (!Array.isArray(slots)) {
      sendError(res, 400, 'INVALID_BODY', 'slots must be an array');
      return;
    }
    if (slots.length > 84) {
      sendError(res, 400, 'TOO_MANY_SLOTS', 'A timetable cannot exceed 84 slots');
      return;
    }

    // Get user's current year and existing timetable (to preserve personal subjectName labels when omitted)
    const [user, existingTimetable] = await Promise.all([
      User.findById(userId).lean(),
      StudentTimetable.findOne({ userId: new Types.ObjectId(userId) }).select('slots').lean(),
    ]);
    if (!user) {
      sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
      return;
    }
    const studentYear = user.year ?? user.currentYear;
    if (!studentYear) {
      sendError(res, 400, 'NO_YEAR', 'Your account has no year set. Please update your year first.');
      return;
    }

    const existingSubjects = new Map<string, string>();
    for (const s of existingTimetable?.slots ?? []) {
      if (s.subjectName) {
        existingSubjects.set(`${s.day}:${s.period}:${String(s.sectionCode).toUpperCase()}`, s.subjectName);
      }
    }

    // Validate slots
    const errors: string[] = [];
    const validatedSlots: { day: string; period: number; sectionCode: string; subjectName?: string }[] = [];

    // Fetch valid section codes for this org
    const orgSectionCodes = await SectionCode.find({
      organizationId: new Types.ObjectId(orgId),
      isActive: true,
    })
      .select('code')
      .lean();
    const validCodes = new Set(orgSectionCodes.map((s) => s.code.toUpperCase()));

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot || typeof slot !== 'object') {
        errors.push(`slots[${i}]: must be an object`);
        continue;
      }

      const rawDay = String(slot.day ?? '');
      const day = normalizeDay(rawDay);
      const period = Number(slot.period);
      const sectionCode = String(slot.sectionCode ?? '').toUpperCase().trim();

      if (!VALID_DAYS.includes(day) && !VALID_DAYS.includes(rawDay.toUpperCase())) {
        errors.push(`slots[${i}]: day must be one of Monday-Sunday (or MON-SUN)`);
        continue;
      }
      if (!Number.isInteger(period) || period < 1 || period > 12) {
        errors.push(`slots[${i}]: period must be an integer between 1 and 12`);
        continue;
      }
      if (!sectionCode) {
        errors.push(`slots[${i}]: sectionCode is required`);
        continue;
      }
      if (!validCodes.has(sectionCode)) {
        errors.push(`slots[${i}]: sectionCode "${sectionCode}" is not valid for your organization`);
        continue;
      }

      let subjectName: string | undefined;
      if (typeof slot.subjectName === 'string') {
        const trimmed = slot.subjectName.trim().slice(0, 60);
        subjectName = trimmed || undefined;
      } else {
        subjectName = existingSubjects.get(`${day}:${period}:${sectionCode}`);
      }

      validatedSlots.push({
        day,
        period,
        sectionCode,
        ...(subjectName ? { subjectName } : {}),
      });
    }

    if (errors.length > 0) {
      sendError(res, 400, 'VALIDATION_ERROR', errors.join('; '));
      return;
    }

    // Deduplicate by (day, period), last write wins
    const dedupedSlots = Array.from(
      new Map(validatedSlots.map((s) => [`${s.day}:${s.period}`, s])).values()
    );

    // Replace timetable (upsert)
    const timetable = await StudentTimetable.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      {
        userId: new Types.ObjectId(userId),
        organizationId: new Types.ObjectId(orgId),
        year: studentYear,
        slots: dedupedSlots,
      },
      { upsert: true, new: true }
    );

    // Await group sync so groups are ready when the client immediately refetches
    try {
      await syncStudentGroups(userId);
    } catch (syncErr) {
      logger.error('syncStudentGroups failed after timetable save', { syncErr });
    }

    sendSuccess(res, timetable);
  } catch (error) {
    logger.error('POST /timetable error', { error: (error as Error).message });
    sendError(res, 500, 'INTERNAL_ERROR', 'Failed to save timetable');
  }
});

export default router;
