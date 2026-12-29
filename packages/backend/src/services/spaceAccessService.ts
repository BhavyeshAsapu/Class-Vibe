import { Types } from 'mongoose';
import {
  SystemSettings,
  LogoutPlacement,
  MobileNavPlacement,
  DashboardStatToggles,
  DashboardStatsConfig,
} from '../models/SystemSettings';

const GLOBAL_SETTINGS_KEY = 'global';

function normalizeLogoutPlacement(value: unknown): LogoutPlacement {
  return value === 'SIDEBAR' ? 'SIDEBAR' : 'SETTINGS';
}

function normalizeMobileNavPlacement(value: unknown): MobileNavPlacement {
  return value === 'SIDEBAR' ? 'SIDEBAR' : 'BOTTOM';
}

function normalizeStatToggles(value: any): DashboardStatToggles {
  return {
    classGroups: value?.classGroups !== false,
    todaysClasses: value?.todaysClasses !== false,
    myYear: value?.myYear !== false,
  };
}

export function normalizeDashboardStats(value: any): DashboardStatsConfig {
  return {
    desktop: normalizeStatToggles(value?.desktop),
    mobile: normalizeStatToggles(value?.mobile),
  };
}

/**
 * Returns global UI/feature settings with safe defaults.
 */
export async function getGlobalSystemSettings(): Promise<{
  spaceEnabled: boolean;
  logoutPlacement: LogoutPlacement;
  mobileNavPlacement: MobileNavPlacement;
  dashboardStats: DashboardStatsConfig;
}> {
  const settings = await SystemSettings.findOne({ key: GLOBAL_SETTINGS_KEY })
    .select('spaceEnabled logoutPlacement mobileNavPlacement dashboardStats')
    .lean();

  return {
    spaceEnabled: settings ? settings.spaceEnabled !== false : true,
    logoutPlacement: normalizeLogoutPlacement(settings?.logoutPlacement),
    mobileNavPlacement: normalizeMobileNavPlacement(settings?.mobileNavPlacement),
    dashboardStats: normalizeDashboardStats(settings?.dashboardStats),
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

/**
 * Updates per-device dashboard stat card visibility (Class Groups, Today's Classes, My Year).
 * Accepts partial desktop/mobile boolean patches and preserves unspecified toggles.
 */
export async function updateDashboardStats(
  patch: { desktop?: Partial<DashboardStatToggles>; mobile?: Partial<DashboardStatToggles> },
  adminUserId?: string
): Promise<DashboardStatsConfig> {
  const setUpdate: Record<string, unknown> = {};
  const keys: Array<keyof DashboardStatToggles> = ['classGroups', 'todaysClasses', 'myYear'];

  for (const device of ['desktop', 'mobile'] as const) {
    const group = patch?.[device];
    if (group && typeof group === 'object') {
      for (const k of keys) {
        if (typeof group[k] === 'boolean') {
          setUpdate[`dashboardStats.${device}.${k}`] = group[k];
        }
      }
    }
  }

  if (adminUserId && Types.ObjectId.isValid(adminUserId)) {
    setUpdate.updatedBy = new Types.ObjectId(adminUserId);
  }

  if (Object.keys(setUpdate).length === 0) {
    const current = await getGlobalSystemSettings();
    return current.dashboardStats;
  }

  const doc = await SystemSettings.findOneAndUpdate(
    { key: GLOBAL_SETTINGS_KEY },
    { $set: setUpdate, $setOnInsert: { key: GLOBAL_SETTINGS_KEY } },
    { upsert: true, new: true }
  )
    .select('dashboardStats')
    .lean();

  return normalizeDashboardStats(doc?.dashboardStats);
}

