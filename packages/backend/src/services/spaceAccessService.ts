import { Types } from 'mongoose';
import { SystemSettings } from '../models/SystemSettings';

const GLOBAL_SETTINGS_KEY = 'global';

/**
 * Returns whether Space access is globally enabled for everyone.
 * Defaults to true when no settings document exists yet.
 */
export async function isGlobalSpaceEnabled(): Promise<boolean> {
  const settings = await SystemSettings.findOne({ key: GLOBAL_SETTINGS_KEY })
    .select('spaceEnabled')
    .lean();

  return settings ? settings.spaceEnabled !== false : true;
}

/**
 * Enables or disables Space access globally for everyone across all universities.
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

