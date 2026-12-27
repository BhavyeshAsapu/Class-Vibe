import { Types } from 'mongoose';
import { SystemSettings, LogoutPlacement, MobileNavPlacement } from '../models/SystemSettings';

const GLOBAL_SETTINGS_KEY = 'global';

function normalizeLogoutPlacement(value: unknown): LogoutPlacement {
  return value === 'SIDEBAR' ? 'SIDEBAR' : 'SETTINGS';
}

function normalizeMobileNavPlacement(value: unknown): MobileNavPlacement {
  return value === 'SIDEBAR' ? 'SIDEBAR' : 'BOTTOM';
}

/**
 * Returns global UI/feature settings with safe defaults.
 */
export async function getGlobalSystemSettings(): Promise<{
  spaceEnabled: boolean;
  logoutPlacement: LogoutPlacement;
  mobileNavPlacement: MobileNavPlacement;
}> {
  const settings = await SystemSettings.findOne({ key: GLOBAL_SETTINGS_KEY })
    .select('spaceEnabled logoutPlacement mobileNavPlacement')
    .lean();

  return {
    spaceEnabled: settings ? settings.spaceEnabled !== false : true,
    logoutPlacement: normalizeLogoutPlacement(settings?.logoutPlacement),
    mobileNavPlacement: normalizeMobileNavPlacement(settings?.mobileNavPlacement),
  };
}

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

/**
 * Returns where the Sign Out button should be placed ('SETTINGS' by default or 'SIDEBAR').
 */
export async function getLogoutPlacement(): Promise<LogoutPlacement> {
  const settings = await SystemSettings.findOne({ key: GLOBAL_SETTINGS_KEY })
    .select('logoutPlacement')
    .lean();

  return normalizeLogoutPlacement(settings?.logoutPlacement);
}

/**
 * Updates global Sign Out button placement for both students and admins.
 */
export async function setLogoutPlacement(
  placement: LogoutPlacement,
  adminUserId?: string
): Promise<LogoutPlacement> {
  const normalized = normalizeLogoutPlacement(placement);
  const update: Record<string, unknown> = {
    logoutPlacement: normalized,
  };

  if (adminUserId && Types.ObjectId.isValid(adminUserId)) {
    update.updatedBy = new Types.ObjectId(adminUserId);
  }

  const doc = await SystemSettings.findOneAndUpdate(
    { key: GLOBAL_SETTINGS_KEY },
    { $set: update, $setOnInsert: { key: GLOBAL_SETTINGS_KEY } },
    { upsert: true, new: true }
  )
    .select('logoutPlacement')
    .lean();

  return normalizeLogoutPlacement(doc?.logoutPlacement ?? normalized);
}

/**
 * Returns mobile navigation placement ('BOTTOM' by default or 'SIDEBAR').
 */
export async function getMobileNavPlacement(): Promise<MobileNavPlacement> {
  const settings = await SystemSettings.findOne({ key: GLOBAL_SETTINGS_KEY })
    .select('mobileNavPlacement')
    .lean();

  return normalizeMobileNavPlacement(settings?.mobileNavPlacement);
}

/**
 * Updates global mobile navigation placement for student mobile views.
 */
export async function setMobileNavPlacement(
  placement: MobileNavPlacement,
  adminUserId?: string
): Promise<MobileNavPlacement> {
  const normalized = normalizeMobileNavPlacement(placement);
  const update: Record<string, unknown> = {
    mobileNavPlacement: normalized,
  };

  if (adminUserId && Types.ObjectId.isValid(adminUserId)) {
    update.updatedBy = new Types.ObjectId(adminUserId);
  }

  const doc = await SystemSettings.findOneAndUpdate(
    { key: GLOBAL_SETTINGS_KEY },
    { $set: update, $setOnInsert: { key: GLOBAL_SETTINGS_KEY } },
    { upsert: true, new: true }
  )
    .select('mobileNavPlacement')
    .lean();

  return normalizeMobileNavPlacement(doc?.mobileNavPlacement ?? normalized);
}

