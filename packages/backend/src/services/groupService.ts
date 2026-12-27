import { Types } from 'mongoose';
import { User } from '../models/User';
import { StudentTimetable } from '../models/StudentTimetable';
import { ClassGroup, IClassGroup } from '../models/ClassGroup';
import { ClassGroupMessage } from '../models/ClassGroupMessage';
import { ClassGroupRead } from '../models/ClassGroupRead';
import { AccountStatus } from '../types/index';
import { logger } from '../config/logger';

/**
 * After saving a student's timetable or changing their year,
 * call this to sync group memberships and memberCounts.
 */
export async function syncStudentGroups(userId: string): Promise<void> {
  try {
    const user = await User.findById(userId).lean();
    if (!user || !user.organizationId) return;

    const orgId = user.organizationId;
    const studentYear = user.year ?? user.currentYear;

    // If student has no year or is not active, just recalc memberCounts for their current groups
    // We'll re-compute all group memberCounts affected by this user's timetable

    const timetable = await StudentTimetable.findOne({ userId: new Types.ObjectId(userId) }).lean();

    // Collect all (orgId, year, day, period, sectionCode) combos this student should belong to
    const targetSlots = (user.accountStatus === AccountStatus.ACTIVE && timetable && studentYear)
      ? timetable.slots
      : [];

    if (targetSlots.length > 0 && studentYear) {
      // Find or create ClassGroups for each slot
      for (const slot of targetSlots) {
        try {
          await ClassGroup.findOneAndUpdate(
            {
              organizationId: orgId,
              year: studentYear,
              day: slot.day,
              period: slot.period,
              sectionCode: slot.sectionCode,
            },
            {
              $setOnInsert: {
                organizationId: orgId,
                year: studentYear,
                day: slot.day,
                period: slot.period,
                sectionCode: slot.sectionCode,
                memberCount: 0,
              },
            },
            { upsert: true, new: true }
          );
        } catch (err: any) {
          // Ignore duplicate key errors from race conditions
          if (err.code !== 11000) {
            logger.error('syncStudentGroups: error creating group', { err });
          }
        }
      }
    }

    // Now recompute memberCounts for all groups in this user's org
    // (including old-year groups so year changes clean up stale/empty groups).
    const groupQuery: Record<string, unknown> = { organizationId: orgId };

    const affectedGroups = await ClassGroup.find(groupQuery).lean();

    for (const group of affectedGroups) {
      const count = await countGroupMembers(
        orgId.toString(),
        group.year,
        group.day as string,
        group.period,
        group.sectionCode
      );

      if (count === 0) {
        // Delete empty groups, their messages, and read cursors
        await Promise.all([
          ClassGroupMessage.deleteMany({ groupId: group._id }),
          ClassGroupRead.deleteMany({ groupId: group._id }),
        ]);
        await ClassGroup.deleteOne({ _id: group._id });
        logger.info('Deleted empty class group', { groupId: group._id });
      } else {
        await ClassGroup.updateOne({ _id: group._id }, { memberCount: count });
      }
    }
  } catch (error) {
    logger.error('syncStudentGroups error', { userId, error });
  }
}

/**
 * Count active students whose timetable has the given slot
 */
async function countGroupMembers(
  orgId: string,
  year: number,
  day: string,
  period: number,
  sectionCode: string
): Promise<number> {
  // Get all active users in this org with this year
  const activeUserIds = await User.find({
    organizationId: new Types.ObjectId(orgId),
    $or: [{ year }, { currentYear: year }],
    accountStatus: AccountStatus.ACTIVE,
  })
    .select('_id')
    .lean();

  if (activeUserIds.length === 0) return 0;

  const ids = activeUserIds.map((u) => u._id);

  // Count those whose timetable has this slot
  const count = await StudentTimetable.countDocuments({
    userId: { $in: ids },
    organizationId: new Types.ObjectId(orgId),
    year,
    slots: {
      $elemMatch: { day, period, sectionCode },
    },
  });

  return count;
}

/**
 * Get all ClassGroups a student belongs to
 */
export async function getStudentGroups(userId: string): Promise<IClassGroup[]> {
  const user = await User.findById(userId).lean();
  if (!user || !user.organizationId) return [];

  const studentYear = user.year ?? user.currentYear;
  if (!studentYear) return [];

  const timetable = await StudentTimetable.findOne({ userId: new Types.ObjectId(userId) }).lean();
  if (!timetable || timetable.slots.length === 0) return [];

  const orgId = user.organizationId;

  // Build OR query for all slots
  const slotConditions = timetable.slots.map((slot) => ({
    organizationId: orgId,
    year: studentYear,
    day: slot.day,
    period: slot.period,
    sectionCode: slot.sectionCode,
  }));

  if (slotConditions.length === 0) return [];

  const groups = await ClassGroup.find({ $or: slotConditions }).lean();
  return groups as unknown as IClassGroup[];
}

/**
 * Check if a user is a current member of a group
 */
export async function isGroupMember(userId: string, groupId: string): Promise<boolean> {
  const user = await User.findById(userId).lean();
  if (!user || !user.organizationId || user.accountStatus !== AccountStatus.ACTIVE) return false;

  const studentYear = user.year ?? user.currentYear;
  if (!studentYear) return false;

  if (!Types.ObjectId.isValid(groupId)) return false;

  const group = await ClassGroup.findById(groupId).lean();
  if (!group) return false;

  // Verify org and year match
  if (group.organizationId.toString() !== user.organizationId.toString()) return false;
  if (group.year !== studentYear) return false;

  // Check if user's timetable has this slot
  const timetable = await StudentTimetable.findOne({
    userId: new Types.ObjectId(userId),
    organizationId: user.organizationId,
    year: studentYear,
    slots: {
      $elemMatch: {
        day: group.day,
        period: group.period,
        sectionCode: group.sectionCode,
      },
    },
  }).lean();

  return !!timetable;
}

/**
 * Get all members belonging to a class group
 */
export async function getGroupMembers(groupId: string, userId: string): Promise<any[]> {
  const isMember = await isGroupMember(userId, groupId);
  if (!isMember) return [];

  const group = await ClassGroup.findById(groupId).lean();
  if (!group) return [];

  const activeUsers = await User.find({
    organizationId: group.organizationId,
    $or: [{ year: group.year }, { currentYear: group.year }],
    accountStatus: AccountStatus.ACTIVE,
  })
    .select('_id')
    .lean();

  if (activeUsers.length === 0) return [];
  const activeIds = activeUsers.map((u) => u._id);

  const matchingTimetables = await StudentTimetable.find({
    userId: { $in: activeIds },
    organizationId: group.organizationId,
    year: group.year,
    slots: {
      $elemMatch: {
        day: group.day,
        period: group.period,
        sectionCode: group.sectionCode,
      },
    },
  })
    .select('userId')
    .lean();

  const memberIds = matchingTimetables.map((t) => t.userId);

  const members = await User.find({
    _id: { $in: memberIds },
    accountStatus: AccountStatus.ACTIVE,
  })
    .select('fullName email profileImageUrl year currentYear bio isOnline lastSeen department spaceStatus helpKarma')
    .sort({ fullName: 1 })
    .lean();

  return members.map((m: any) => ({
    _id: m._id.toString(),
    id: m._id.toString(),
    fullName: m.fullName,
    email: m.email,
    profileImageUrl: m.profileImageUrl,
    year: m.year ?? m.currentYear,
    bio: m.bio,
    department: m.department,
    spaceStatus: m.spaceStatus,
    helpKarma: m.helpKarma || 0,
    isOnline: !!m.isOnline,
    lastSeen: m.lastSeen,
  }));
}
