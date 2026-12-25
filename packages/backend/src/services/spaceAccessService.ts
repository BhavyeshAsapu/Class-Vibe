import { Types } from 'mongoose';
import { SystemSettings } from '../models/SystemSettings';

const GLOBAL_SETTINGS_KEY = 'global';

/**
 * Returns whether Space is globally enabled.
 * Defaults to true when no settings document exists yet.
 */
export async function isGlobalSpaceEnabled(): Promise<boolean> {
  const settings = await SystemSettings.findOne({ key: GLOBAL_SETTINGS_KEY })
    .select('spaceEnabled')
    .lean();

  return settings ? settings.spaceEnabled !== false : true;
}

/**
 * Enables or disables Space globally for all universities and students.
 * Individual student blocks (isSpaceBlocked) are preserved across toggles.
 */
export async function setGlobalSpaceEnabled(
  enabled: boolean,
  adminUserId?: string
): Promise<boolean> {
  const update: Record<string, unknown> = {
    spaceEnabled: Boolean(enabled),
  };

  if (adminUserId && Types.ObjectId.isValid(adminUserId)) {
    update.updatedBy = new Types.ObjectId(adminUserId);
  }

  const doc = await SystemSettings.findOneAndUpdate(
    { key: GLOBAL_SETTINGS_KEY },
    { $set: update, $setOnInsert: { key: GLOBAL_SETTINGS_KEY } },
    { upsert: true, new: true }
  )
    .select('spaceEnabled')
    .lean();

  return doc ? doc.spaceEnabled !== false : Boolean(enabled);
}

/**
 * Pure helper to calculate effective Space access for a user.
 */
export function computeEffectiveSpaceAccess(
  globalEnabled: boolean,
  user: { isSpaceBlocked?: boolean } | null | undefined
): boolean {
  if (!user) return false;
  return Boolean(globalEnabled) && !Boolean(user.isSpaceBlocked);
}

/**
 * Calculates effective Space access from the DB global setting and user's block flag.
 */
export async function getEffectiveSpaceAccess(
  user: { isSpaceBlocked?: boolean } | null | undefined
): Promise<{ hasAccess: boolean; globalEnabled: boolean; isSpaceBlocked: boolean }> {
  const globalEnabled = await isGlobalSpaceEnabled();
  const isSpaceBlocked = Boolean(user?.isSpaceBlocked);
  return {
    hasAccess: computeEffectiveSpaceAccess(globalEnabled, user),
    globalEnabled,
    isSpaceBlocked,
  };
}
