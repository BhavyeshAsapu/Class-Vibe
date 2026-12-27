import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/env';
import { Session } from '../models/Session';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { logger } from '../config/logger';
import { JwtPayload, UserRole, AuditAction } from '../types/index';
import type { Types } from 'mongoose';

const BCRYPT_ROUNDS = 12;
const ACCESS_TOKEN_COOKIE = 'cv_access_token';
const REFRESH_TOKEN_COOKIE = 'cv_refresh_token';

export { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE };

export function generateAccessToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, config.JWT_ACCESS_SECRET, {
    expiresIn: config.JWT_ACCESS_EXPIRES_IN as unknown as number,
    issuer: 'classvibe',
    audience: 'classvibe-client',
  });
}

export function generateRefreshToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, config.JWT_REFRESH_SECRET, {
    expiresIn: config.JWT_REFRESH_EXPIRES_IN as unknown as number,
    issuer: 'classvibe',
    audience: 'classvibe-client',
  });
}

export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, config.JWT_ACCESS_SECRET, {
    issuer: 'classvibe',
    audience: 'classvibe-client',
  }) as JwtPayload;
}

export function verifyRefreshToken(token: string): JwtPayload {
  return jwt.verify(token, config.JWT_REFRESH_SECRET, {
    issuer: 'classvibe',
    audience: 'classvibe-client',
  }) as JwtPayload;
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Create a new session and return both tokens
 */
export async function createSession(
  userId: Types.ObjectId,
  organizationId: Types.ObjectId | undefined,
  role: UserRole,
  ipAddress: string,
  userAgent: string
): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> {
  const sessionId = uuidv4();

  const payload: Omit<JwtPayload, 'iat' | 'exp'> = {
    sub: userId.toString(),
    organizationId: organizationId?.toString(),
    role,
    sessionId,
  };

  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);
  const refreshTokenHash = hashRefreshToken(refreshToken);

  // Calculate expiry (7 days for refresh token)
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  await Session.create({
    userId,
    organizationId,
    sessionId,
    refreshTokenHash,
    ipAddress,
    userAgent,
    isValid: true,
    lastActiveAt: new Date(),
    expiresAt,
  });

  logger.info('Session created', { userId: userId.toString(), sessionId, ipAddress });

  return { accessToken, refreshToken, sessionId };
}

/**
 * Invalidate a specific session
 */
export async function invalidateSession(sessionId: string): Promise<void> {
  await Session.findOneAndUpdate({ sessionId }, { isValid: false });
}

/**
 * Invalidate all sessions for a user
 */
export async function invalidateAllSessions(userId: Types.ObjectId): Promise<void> {
  await Session.updateMany({ userId, isValid: true }, { isValid: false });
  logger.info('All sessions invalidated', { userId: userId.toString() });
}

/**
 * Refresh access token using refresh token
 */
export async function refreshAccessToken(
  refreshToken: string,
  ipAddress: string
): Promise<{ accessToken: string; refreshToken: string } | null> {
  try {
    const payload = verifyRefreshToken(refreshToken);
    const tokenHash = hashRefreshToken(refreshToken);

    // Atomically consume old session to prevent concurrent double-rotation races
    const session = await Session.findOneAndUpdate(
      {
        sessionId: payload.sessionId,
        refreshTokenHash: tokenHash,
        isValid: true,
        expiresAt: { $gt: new Date() },
      },
      { $set: { isValid: false } },
      { new: false }
    ).select('+refreshTokenHash');

    if (!session) {
      logger.warn('Invalid refresh token attempt', { sessionId: payload.sessionId, ipAddress });
      return null;
    }

    const user = await User.findById(payload.sub);
    if (!user || user.accountStatus !== 'ACTIVE') {
      return null;
    }

    const newSessionId = uuidv4();
    const newPayload: Omit<JwtPayload, 'iat' | 'exp'> = {
      sub: user._id.toString(),
      organizationId: user.organizationId?.toString(),
      role: user.role,
      sessionId: newSessionId,
    };

    const newAccessToken = generateAccessToken(newPayload);
    const newRefreshToken = generateRefreshToken(newPayload);
    const newRefreshTokenHash = hashRefreshToken(newRefreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await Session.create({
      userId: user._id,
      organizationId: user.organizationId,
      sessionId: newSessionId,
      refreshTokenHash: newRefreshTokenHash,
      ipAddress,
      userAgent: session.userAgent,
      isValid: true,
      lastActiveAt: new Date(),
      expiresAt,
    });

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      logger.debug('Refresh token expired', { ipAddress });
    } else {
      logger.warn('Refresh token verification failed', { error });
    }
    return null;
  }
}

/**
 * Get cookie options for secure token storage
 */
function resolveCookieSameSite(): 'strict' | 'lax' | 'none' {
  if (config.COOKIE_SAME_SITE) {
    return config.COOKIE_SAME_SITE;
  }
  // When deployed cross-site on Render without a shared COOKIE_DOMAIN,
  // browsers require SameSite=None; Secure for credentialed requests.
  if (
    (config.NODE_ENV === 'production' || process.env['RENDER'] === 'true') &&
    !config.COOKIE_DOMAIN
  ) {
    return 'none';
  }
  return 'strict';
}

function getBaseCookieOptions() {
  const sameSite = resolveCookieSameSite();
  // Browsers require Secure=true whenever SameSite=None
  const secure = config.NODE_ENV === 'production' || sameSite === 'none';
  return {
    httpOnly: true,
    secure,
    sameSite,
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN.trim() } : {}),
  };
}

function getRefreshCookiePath(): string {
  // Use path '/' for cross-site cookies; keep restricted path for same-site/local
  return resolveCookieSameSite() === 'none' ? '/' : '/api/auth/refresh';
}

export function getEffectiveCookieConfig() {
  const base = getBaseCookieOptions();
  return {
    ...base,
    accessPath: '/',
    refreshPath: getRefreshCookiePath(),
  };
}

export function getAccessTokenCookieOptions() {
  return {
    ...getBaseCookieOptions(),
    maxAge: 15 * 60 * 1000, // 15 minutes
    path: '/',
  };
}

export function getRefreshTokenCookieOptions() {
  return {
    ...getBaseCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: getRefreshCookiePath(),
  };
}

export function clearAuthCookieOptions() {
  return {
    ...getBaseCookieOptions(),
    maxAge: 0,
    path: '/',
  };
}

export function clearRefreshTokenCookieOptions() {
  return {
    ...getBaseCookieOptions(),
    maxAge: 0,
    path: getRefreshCookiePath(),
  };
}
