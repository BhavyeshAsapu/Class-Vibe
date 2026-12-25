import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../auth/tokenService';
import { User } from '../models/User';
import { Session } from '../models/Session';
import { logger } from '../config/logger';
import { UserRole, AccountStatus, JwtPayload } from '../types/index';
import { sendError } from '../utils/response';

// Extend Express Request to include authenticated user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: UserRole;
        organizationId?: string;
        sessionId: string;
        accountStatus: AccountStatus;
        mustChangePassword: boolean;
      };
    }
  }
}

const ACCESS_TOKEN_COOKIE = 'cv_access_token';

/**
 * Core authentication middleware — verifies JWT from HTTP-only cookie
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const token = req.cookies?.[ACCESS_TOKEN_COOKIE] || bearerToken;

    if (!token) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    let payload: JwtPayload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      sendError(res, 401, 'TOKEN_INVALID', 'Invalid or expired token');
      return;
    }

    // Verify session is still valid in DB
    const session = await Session.findOne({
      sessionId: payload.sessionId,
      isValid: true,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      sendError(res, 401, 'SESSION_INVALID', 'Session has been invalidated');
      return;
    }

    // Verify user still exists and is active
    const user = await User.findById(payload.sub).select(
      '+accountStatus +role +organizationId +mustChangePassword'
    );

    if (!user) {
      sendError(res, 401, 'USER_NOT_FOUND', 'User not found');
      return;
    }

    if (user.accountStatus === AccountStatus.BANNED) {
      sendError(res, 403, 'ACCOUNT_BANNED', 'Your account has been permanently banned');
      return;
    }

    if (user.accountStatus === AccountStatus.SUSPENDED) {
      sendError(res, 403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended');
      return;
    }

    if (user.accountStatus === AccountStatus.DEACTIVATED) {
      sendError(res, 403, 'ACCOUNT_DEACTIVATED', 'Your account has been deactivated');
      return;
    }

    // Update session activity timestamp (non-blocking)
    session.lastActiveAt = new Date();
    session.save().catch((err) => logger.error('Failed to update session lastActiveAt', err));

    req.user = {
      id:                  user._id.toString(),
      email:               user.email,
      role:                user.role,
      organizationId:      user.organizationId?.toString(),
      sessionId:           payload.sessionId,
      accountStatus:       user.accountStatus,
      mustChangePassword:  user.mustChangePassword,
    };

    next();
  } catch (error) {
    logger.error('Authentication middleware error:', error);
    sendError(res, 500, 'AUTH_ERROR', 'Authentication failed');
  }
}

/** Alias for authenticate */
export const requireAuth = authenticate;

/**
 * Require specific roles — must be used after authenticate
 */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      return;
    }

    if (!roles.includes(req.user.role)) {
      logger.warn('Unauthorized role access attempt', {
        userId: req.user.id,
        requiredRoles: roles,
        userRole: req.user.role,
        path: req.path,
      });
      sendError(res, 403, 'INSUFFICIENT_PERMISSIONS', 'You do not have permission to perform this action');
      return;
    }

    next();
  };
}

/**
 * Require organization membership — validates user belongs to the org in the request
 */
export function requireOrgMembership(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
    return;
  }

  const orgId = req.params.organizationId || req.query.organizationId as string;

  if (orgId && req.user.role !== UserRole.ADMIN) {
    if (req.user.organizationId !== orgId) {
      logger.warn('Cross-org access attempt blocked', {
        userId: req.user.id,
        userOrgId: req.user.organizationId,
        requestedOrgId: orgId,
        path: req.path,
      });
      sendError(res, 403, 'ORG_ACCESS_DENIED', 'Access to this organization is not permitted');
      return;
    }
  }

  next();
}

/**
 * Block access if user must change password first
 */
export function requirePasswordChanged(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
    return;
  }

  if (req.path.includes('/auth/change-password') || req.path.includes('/auth/logout')) {
    next();
    return;
  }

  if (req.user.mustChangePassword) {
    sendError(res, 403, 'MUST_CHANGE_PASSWORD', 'You must change your password before continuing');
    return;
  }

  next();
}
