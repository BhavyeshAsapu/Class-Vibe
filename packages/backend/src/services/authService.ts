import { config } from '../config/env';
import { User } from '../models/User';
import { OrganizationDomain } from '../models/OrganizationDomain';
import { Organization } from '../models/Organization';
import { AuditLog } from '../models/AuditLog';
import { Session } from '../models/Session';
import { logger } from '../config/logger';
import { getGlobalSystemSettings } from './spaceAccessService';
import { AccountStatus, AuditAction, UserRole } from '../types/index';
import { validatePasswordStrength } from '../moderation/contentFilter';
import {
  createSession,
  invalidateSession,
  invalidateAllSessions,
  refreshAccessToken as refreshToken,
  getAccessTokenCookieOptions,
  getRefreshTokenCookieOptions,
  clearAuthCookieOptions,
  clearRefreshTokenCookieOptions,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '../auth/tokenService';
import type { Request } from 'express';

export class AuthService {
  /**
   * Resolve organization from email domain
   */
  async resolveOrganizationFromEmail(email: string): Promise<{
    organizationId: string;
    organizationName: string;
    studentIdPattern: string;
  } | null> {
    if (!email || typeof email !== 'string') return null;
    const cleanEmail = email.trim();
    const atIndex = cleanEmail.lastIndexOf('@');
    if (atIndex <= 0 || atIndex === cleanEmail.length - 1) return null;

    const rawDomain = cleanEmail.slice(atIndex + 1).trim();
    if (!rawDomain || rawDomain.includes(' ') || !rawDomain.includes('.')) {
      return null;
    }
    const domain = rawDomain.toLowerCase();

    const orgDomain = await OrganizationDomain.findOne({
      domain,
      isActive: true,
    });

    if (!orgDomain) return null;

    const org = await Organization.findById(orgDomain.organizationId);
    if (!org || !org.isActive) return null;

    return {
      organizationId: org._id.toString(),
      organizationName: org.name,
      studentIdPattern: (org as any).studentIdPattern || '^(\\d+)',
    };
  }

  /**
   * Extract student ID from email based on organization pattern
   */
  extractStudentId(email: string, pattern: string): string | null {
    const localPart = email.split('@')[0];
    if (!localPart) return null;

    try {
      const regex = new RegExp(pattern);
      const match = localPart.match(regex);
      return match ? match[1] || match[0] : localPart;
    } catch {
      return localPart; // Fallback to full local part
    }
  }

  /**
   * Register a new student
   * Simplified: always creates STUDENT role, uses organizationId directly
   */
  async register(
    email: string,
    fullName: string,
    password: string,
    currentYear?: number,
    organizationId?: string,
    academicYear?: string
  ): Promise<{ success: boolean; message: string; userId?: string }> {
    const cleanEmail = email.trim().toLowerCase();

    // Validate password strength
    const pwStrength = validatePasswordStrength(password);
    if (!pwStrength.isValid) {
      return { success: false, message: pwStrength.errors[0] };
    }

    // Validate year
    const year = Number(currentYear);
    if (!currentYear || ![1, 2, 3, 4].includes(year)) {
      return { success: false, message: 'Year must be 1, 2, 3, or 4' };
    }

    // Resolve organization
    let resolvedOrgId: string;
    if (organizationId) {
      const org = await Organization.findById(organizationId);
      if (!org || !org.isActive) {
        return { success: false, message: 'Selected organization not found or inactive' };
      }
      resolvedOrgId = org._id.toString();
    } else {
      return { success: false, message: 'Please select your university from the list' };
    }

    // Check for existing user
    const existing = await User.findOne({ email: cleanEmail });
    if (existing && existing.emailVerified) {
      return { success: false, message: 'An account with this email already exists' };
    }

    // Create or update user — always STUDENT role
    if (existing) {
      existing.fullName = fullName;
      existing.password = password; // hashed by pre-save hook
      existing.emailVerified = true;
      existing.accountStatus = AccountStatus.ACTIVE;
      existing.organizationId = resolvedOrgId as any;
      existing.year = year;
      existing.currentYear = year;
      existing.role = UserRole.STUDENT;
      await existing.save();
      return { success: true, message: 'Account created successfully', userId: existing._id.toString() };
    }

    const user = await User.create({
      email: cleanEmail,
      password,
      fullName,
      organizationId: resolvedOrgId,
      year,
      currentYear: year,
      role: UserRole.STUDENT,
      accountStatus: AccountStatus.ACTIVE,
      emailVerified: true,
    });

    logger.info('New student registered', {
      userId: user._id.toString(),
      organizationId: resolvedOrgId,
      year,
    });

    return { success: true, message: 'Account created successfully', userId: user._id.toString() };
  }

  /**
   * Login user
   */
  async login(
    emailOrStudentId: string,
    password: string,
    ipAddress: string,
    userAgent: string
  ): Promise<{
    success: boolean;
    message: string;
    accessToken?: string;
    refreshToken?: string;
    sessionId?: string;
    user?: {
      id: string;
      _id?: string;
      email: string;
      fullName: string;
      role: string;
      organizationId?: string;
      mustChangePassword: boolean;
      accountStatus?: string;
      year?: number;
      currentYear?: number;
      profileImageUrl?: string;
      bio?: string;
      department?: string;
      spaceStatus?: string;
      helpKarma?: number;
      helpfulCount?: number;
      privacySettings?: any;
      notificationSettings?: any;
      isOnline?: boolean;
      hasSpaceAccess?: boolean;
      logoutPlacement?: 'SETTINGS' | 'SIDEBAR';
      mobileNavPlacement?: 'BOTTOM' | 'SIDEBAR';
      dashboardStats?: {
        desktop: { classGroups: boolean; todaysClasses: boolean; myYear: boolean };
        mobile: { classGroups: boolean; todaysClasses: boolean; myYear: boolean };
      };
    };
  }> {
    const cleanIdentifier = (emailOrStudentId || '').trim();
    if (!cleanIdentifier) {
      logger.warn('[Auth Diagnostic] Login failed: Empty identifier provided', { ipAddress });
      return { success: false, message: 'Invalid credentials' };
    }

    // Find user by email or student ID
    let user;
    if (cleanIdentifier.includes('@')) {
      user = await User.findOne({ email: cleanIdentifier.toLowerCase() }).select(
        '+password +failedLoginAttempts +lockedUntil'
      );
    } else {
      // Student ID login — search by student ID (trimmed, case-insensitive match for alphanumeric IDs like SA001)
      const escapedId = cleanIdentifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      user = await User.findOne({
        studentId: { $regex: new RegExp(`^${escapedId}$`, 'i') },
      }).select('+password +failedLoginAttempts +lockedUntil');
    }

    if (!user) {
      logger.warn('[Auth Diagnostic] Login failed: User not found', {
        identifierType: cleanIdentifier.includes('@') ? 'email' : 'studentId',
        ipAddress,
      });
      // Generic message to prevent user enumeration
      return { success: false, message: 'Invalid credentials' };
    }

    // Check account status
    if (user.accountStatus === AccountStatus.BANNED) {
      logger.warn('[Auth Diagnostic] Login failed: Account banned', { userId: user._id.toString() });
      return { success: false, message: 'This account has been permanently banned' };
    }
    if (user.accountStatus === AccountStatus.SUSPENDED) {
      logger.warn('[Auth Diagnostic] Login failed: Account suspended', { userId: user._id.toString() });
      return { success: false, message: 'This account has been suspended' };
    }
    if (user.accountStatus === AccountStatus.DEACTIVATED) {
      logger.warn('[Auth Diagnostic] Login failed: Account deactivated', { userId: user._id.toString() });
      return { success: false, message: 'This account has been deactivated' };
    }
    if (!user.emailVerified || user.accountStatus === AccountStatus.PENDING_VERIFICATION) {
      logger.warn('[Auth Diagnostic] Login failed: Email unverified', { userId: user._id.toString() });
      return { success: false, message: 'Please verify your email before logging in' };
    }

    // Verify password
    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      await user.incrementFailedLogins();

      logger.warn('[Auth Diagnostic] Login failed: Password mismatch', {
        userId: user._id.toString(),
        failedLoginAttempts: user.failedLoginAttempts,
        isLocked: user.isAccountLocked(),
      });

      await AuditLog.create({
        organizationId: user.organizationId,
        actorId: user._id,
        actorEmail: user.email,
        action: AuditAction.USER_LOGIN_FAILED,
        details: { reason: 'wrong_password', ipAddress },
        ipAddress,
        userAgent,
      });

      return { success: false, message: 'Invalid credentials' };
    }

    // Reset failed login attempts
    await user.resetFailedLogins();

    // Create session
    const session = await createSession(
      user._id,
      user.organizationId,
      user.role,
      ipAddress,
      userAgent
    );

    // Audit log success
    await AuditLog.create({
      organizationId: user.organizationId,
      actorId: user._id,
      actorEmail: user.email,
      actorRole: user.role,
      action: AuditAction.USER_LOGIN,
      details: { ipAddress },
      ipAddress,
      userAgent,
    });

    logger.info('User logged in', {
      userId: user._id.toString(),
      role: user.role,
      ipAddress,
    });

    const { spaceEnabled, logoutPlacement, mobileNavPlacement, dashboardStats } = await getGlobalSystemSettings();

    return {
      success: true,
      message: 'Login successful',
      ...session,
      user: {
        id: user._id.toString(),
        _id: user._id.toString(),
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        accountStatus: user.accountStatus,
        organizationId: user.organizationId?.toString() || undefined,
        year: user.year ?? user.currentYear ?? undefined,
        currentYear: user.currentYear ?? user.year ?? undefined,
        mustChangePassword: user.mustChangePassword,
        profileImageUrl: user.profileImageUrl,
        bio: user.bio,
        department: user.department || '',
        spaceStatus: user.spaceStatus || '',
        helpKarma: user.helpKarma || 0,
        helpfulCount: user.helpfulCount || 0,
        privacySettings: user.privacySettings || {
          whoCanSendFriendRequests: 'EVERYONE',
          whoCanSendMessages: 'EVERYONE',
          allowAcademicHelpRequests: true,
          showOnlineStatus: true,
          showLastSeen: true,
          profileVisibility: 'SAME_ORG',
        },
        notificationSettings: user.notificationSettings || {
          academicHelp: true,
          classGroupMessages: true,
          securityNotifications: true,
          messages: true,
          friendRequests: true,
          mentions: true,
        },
        isOnline: user.isOnline,
        hasSpaceAccess: spaceEnabled,
        logoutPlacement,
        mobileNavPlacement,
        dashboardStats,
      },
    };
  }

  /**
   * Logout — invalidate current session
   */
  async logout(sessionId: string, userId: string): Promise<void> {
    await invalidateSession(sessionId);
    await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen: new Date() }).catch(() => { });

    await AuditLog.create({
      actorId: userId,
      action: AuditAction.USER_LOGOUT,
      details: { sessionId },
    });
  }

  /**
   * Logout from all devices
   */
  async logoutAll(userId: string): Promise<void> {
    const { Types } = await import('mongoose');
    await invalidateAllSessions(new Types.ObjectId(userId));
    await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen: new Date() }).catch(() => { });
  }

  /**
   * Change password
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    sessionId: string
  ): Promise<{ success: boolean; message: string }> {
    const user = await User.findById(userId).select('+password');
    if (!user) {
      return { success: false, message: 'User not found' };
    }

    const isValid = await user.comparePassword(currentPassword);
    if (!isValid) {
      return { success: false, message: 'Current password is incorrect' };
    }

    const pwStrength = validatePasswordStrength(newPassword);
    if (!pwStrength.isValid) {
      return { success: false, message: pwStrength.errors[0] };
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    await user.save();

    // Invalidate all other sessions
    await Session.updateMany(
      { userId, sessionId: { $ne: sessionId }, isValid: true },
      { isValid: false }
    );

    await AuditLog.create({
      organizationId: user.organizationId,
      actorId: user._id,
      actorEmail: user.email,
      action: AuditAction.PASSWORD_CHANGED,
      details: { reason: 'user_initiated' },
    });

    return { success: true, message: 'Password changed successfully' };
  }

  /**
   * Reset password directly (no OTP required)
   */
  async resetPassword(
    email: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> {
    const pwStrength = validatePasswordStrength(newPassword);
    if (!pwStrength.isValid) {
      return { success: false, message: pwStrength.errors[0] };
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return { success: false, message: 'User not found' };
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    user.failedLoginAttempts = 0;
    user.lockedUntil = undefined;
    await user.save();

    // Invalidate all sessions
    const { Types } = await import('mongoose');
    await invalidateAllSessions(new Types.ObjectId(user._id.toString()));

    await AuditLog.create({
      organizationId: user.organizationId,
      actorId: user._id,
      actorEmail: user.email,
      action: AuditAction.PASSWORD_RESET,
      details: { method: 'direct' },
    });

    return { success: true, message: 'Password reset successfully' };
  }

  /**
   * Unlock account and reset failed login attempts (authorized administrative procedure)
   */
  async unlockAccount(
    targetUserId: string,
    adminUserId: string,
    adminRole: UserRole,
    adminOrgId?: string
  ): Promise<{ success: boolean; message: string }> {
    const user = await User.findById(targetUserId);
    if (!user) {
      return { success: false, message: 'User not found' };
    }

    // Role check: ADMIN can unlock anyone
    if (adminRole !== UserRole.ADMIN) {
      return { success: false, message: 'Forbidden: Insufficient privileges to unlock accounts' };
    }

    user.failedLoginAttempts = 0;
    user.lockedUntil = undefined;
    await user.save();

    const { Types } = await import('mongoose');
    await AuditLog.create({
      organizationId: user.organizationId,
      actorId: new Types.ObjectId(adminUserId),
      action: AuditAction.USER_UNLOCKED,
      resourceType: 'User',
      resourceId: user._id,
      details: { action: 'account_unlocked', unlockedBy: adminUserId },
    });

    logger.info('User account unlocked by administrator', {
      targetUserId: user._id.toString(),
      adminUserId,
    });

    return { success: true, message: 'Account unlocked successfully' };
  }

  /**
   * Get active sessions for user
   */
  async getActiveSessions(userId: string) {
    const sessions = await Session.find({
      userId,
      isValid: true,
      expiresAt: { $gt: new Date() },
    })
      .select('-refreshTokenHash')
      .sort({ lastActiveAt: -1 });

    return sessions.map((s) => ({
      sessionId: s.sessionId,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      lastActiveAt: s.lastActiveAt,
      createdAt: s.createdAt,
    }));
  }
}

export const authService = new AuthService();

// Re-export token helpers for use in controllers
export {
  refreshToken,
  getAccessTokenCookieOptions,
  getRefreshTokenCookieOptions,
  clearAuthCookieOptions,
  clearRefreshTokenCookieOptions,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
};
