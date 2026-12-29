import { Request, Response } from 'express';
import { authService } from '../services/authService';
import { refreshAccessToken as refreshToken, getAccessTokenCookieOptions, getRefreshTokenCookieOptions, clearAuthCookieOptions, clearRefreshTokenCookieOptions } from '../auth/tokenService';
import { sendSuccess, sendError } from '../utils/response';
import { getGlobalSystemSettings } from '../services/spaceAccessService';
import { disconnectUserSockets } from '../websocket/socketServer';
import { logger } from '../config/logger';

const ACCESS_TOKEN_COOKIE = 'cv_access_token';
const REFRESH_TOKEN_COOKIE = 'cv_refresh_token';

export class AuthController {
  /**
   * POST /api/auth/register
   */
  async register(req: Request, res: Response): Promise<void> {
    try {
      const { email, fullName, password, currentYear, year, organizationId, academicYear } = req.body;
      const ipAddress = req.ip || req.socket?.remoteAddress || 'unknown';
      const userAgent = req.headers['user-agent'] || 'unknown';

      // Accept either `year` or `currentYear` from the request body
      const resolvedYear = year || currentYear;

      const result = await authService.register(email, fullName, password, resolvedYear, organizationId, academicYear);

      if (!result.success) {
        sendError(res, 400, 'REGISTRATION_FAILED', result.message);
        return;
      }

      // Auto-login after successful registration
      if (result.userId) {
        const loginResult = await authService.login(email, password, ipAddress, userAgent);
        if (loginResult.success && loginResult.accessToken && loginResult.refreshToken) {
          res.cookie(ACCESS_TOKEN_COOKIE, loginResult.accessToken, getAccessTokenCookieOptions());
          res.cookie(REFRESH_TOKEN_COOKIE, loginResult.refreshToken, getRefreshTokenCookieOptions());
          sendSuccess(
            res,
            {
              message: result.message,
              userId: result.userId,
              user: loginResult.user,
              accessToken: loginResult.accessToken,
            },
            201
          );
          return;
        }
      }

      sendSuccess(res, { message: result.message, userId: result.userId }, 201);
    } catch (error) {
      logger.error('register handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * POST /api/auth/login
   */
  async login(req: Request, res: Response): Promise<void> {
    try {
      // Accept either 'email' or 'emailOrStudentId' field from client
      const { emailOrStudentId, email, password } = req.body;
      const identifier = emailOrStudentId || email;
      const ipAddress = req.ip || req.socket?.remoteAddress || 'unknown';
      const userAgent = req.headers['user-agent'] || 'unknown';

      const result = await authService.login(identifier, password, ipAddress, userAgent);

      if (!result.success) {
        sendError(res, 401, 'LOGIN_FAILED', result.message);
        return;
      }

      // Set tokens as HTTP-only cookies
      res.cookie(ACCESS_TOKEN_COOKIE, result.accessToken!, getAccessTokenCookieOptions());
      res.cookie(REFRESH_TOKEN_COOKIE, result.refreshToken!, getRefreshTokenCookieOptions());

      sendSuccess(res, {
        user: result.user,
        accessToken: result.accessToken,
        message: 'Login successful',
      });
    } catch (error) {
      logger.error('Login handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * POST /api/auth/refresh
   */
  async refreshTokens(req: Request, res: Response): Promise<void> {
    try {
      const refreshTokenValue = req.cookies?.[REFRESH_TOKEN_COOKIE];
      const ipAddress = req.ip || req.socket?.remoteAddress || 'unknown';

      if (!refreshTokenValue) {
        sendError(res, 401, 'NO_REFRESH_TOKEN', 'No refresh token provided');
        return;
      }

      const result = await refreshToken(refreshTokenValue, ipAddress);

      if (!result) {
        res.clearCookie(ACCESS_TOKEN_COOKIE, clearAuthCookieOptions());
        res.clearCookie(REFRESH_TOKEN_COOKIE, clearRefreshTokenCookieOptions());
        res.clearCookie(REFRESH_TOKEN_COOKIE, clearAuthCookieOptions());
        sendError(res, 401, 'REFRESH_FAILED', 'Session expired. Please login again.');
        return;
      }

      res.cookie(ACCESS_TOKEN_COOKIE, result.accessToken, getAccessTokenCookieOptions());
      res.cookie(REFRESH_TOKEN_COOKIE, result.refreshToken, getRefreshTokenCookieOptions());

      sendSuccess(res, { message: 'Token refreshed', accessToken: result.accessToken });
    } catch (error) {
      logger.error('refreshTokens handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * POST /api/auth/logout
   */
  async logout(req: Request, res: Response): Promise<void> {
    try {
      if (req.user) {
        await authService.logout(req.user.sessionId, req.user.id);
      }

      res.clearCookie(ACCESS_TOKEN_COOKIE, clearAuthCookieOptions());
      res.clearCookie(REFRESH_TOKEN_COOKIE, clearRefreshTokenCookieOptions());
      res.clearCookie(REFRESH_TOKEN_COOKIE, clearAuthCookieOptions());

      sendSuccess(res, { message: 'Logged out successfully' });
    } catch (error) {
      logger.error('logout handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * POST /api/auth/logout-all
   */
  async logoutAll(req: Request, res: Response): Promise<void> {
    try {
      if (req.user) {
        await authService.logoutAll(req.user.id);
        disconnectUserSockets(req.user.id);
      }

      res.clearCookie(ACCESS_TOKEN_COOKIE, clearAuthCookieOptions());
      res.clearCookie(REFRESH_TOKEN_COOKIE, clearRefreshTokenCookieOptions());
      res.clearCookie(REFRESH_TOKEN_COOKIE, clearAuthCookieOptions());

      sendSuccess(res, { message: 'Logged out from all devices' });
    } catch (error) {
      logger.error('logoutAll handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * POST /api/auth/change-password
   */
  async changePassword(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
        return;
      }

      const { currentPassword, newPassword } = req.body;
      const result = await authService.changePassword(
        req.user.id,
        currentPassword,
        newPassword,
        req.user.sessionId
      );

      if (!result.success) {
        sendError(res, 400, 'PASSWORD_CHANGE_FAILED', result.message);
        return;
      }

      sendSuccess(res, { message: result.message });
    } catch (error) {
      logger.error('changePassword handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * POST /api/auth/forgot-password
   */
  async forgotPassword(req: Request, res: Response): Promise<void> {
    // Always return success (anti-enumeration) — no OTP is sent
    sendSuccess(res, {
      message: 'If an account exists with this email, you will receive a password reset code.',
    });
  }

  /**
   * POST /api/auth/reset-password
   */
  async resetPassword(req: Request, res: Response): Promise<void> {
    try {
      const { email, newPassword } = req.body;

      const result = await authService.resetPassword(email, newPassword);

      if (!result.success) {
        sendError(res, 400, 'RESET_FAILED', result.message);
        return;
      }

      sendSuccess(res, { message: result.message });
    } catch (error) {
      logger.error('resetPassword handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * GET /api/auth/me
   */
  async me(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
        return;
      }

      const { User } = await import('../models/User');
      const user = await User.findById(req.user.id).populate('organizationId', 'name shortName').lean();

      if (!user) {
        sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
        return;
      }

      const { spaceEnabled, logoutPlacement, mobileNavPlacement, dashboardStats } = await getGlobalSystemSettings();

      sendSuccess(res, {
        id: user._id.toString(),
        _id: user._id.toString(),
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        accountStatus: user.accountStatus,
        organization: user.organizationId,
        organizationId: user.organizationId ? (user.organizationId as any)._id?.toString() ?? user.organizationId.toString() : null,
        year: user.year ?? user.currentYear ?? null,
        currentYear: user.currentYear ?? user.year ?? null,
        profileImageUrl: user.profileImageUrl,
        bio: user.bio,
        department: user.department || '',
        spaceStatus: user.spaceStatus || '',
        helpKarma: user.helpKarma || 0,
        helpfulCount: user.helpfulCount || 0,
        mustChangePassword: user.mustChangePassword,
        privacySettings: {
          whoCanSendFriendRequests: 'EVERYONE',
          whoCanSendMessages: 'EVERYONE',
          allowAcademicHelpRequests: true,
          showOnlineStatus: true,
          showLastSeen: true,
          profileVisibility: 'SAME_ORG',
          ...(user.privacySettings ? (typeof (user.privacySettings as any).toObject === 'function' ? (user.privacySettings as any).toObject() : user.privacySettings) : {}),
        },
        notificationSettings: {
          academicHelp: true,
          classGroupMessages: true,
          securityNotifications: true,
          messages: true,
          friendRequests: true,
          mentions: true,
          ...(user.notificationSettings ? (typeof (user.notificationSettings as any).toObject === 'function' ? (user.notificationSettings as any).toObject() : user.notificationSettings) : {}),
        },
        isOnline: user.isOnline,
        lastSeen: user.lastSeen,
        hasSpaceAccess: spaceEnabled,
        logoutPlacement,
        mobileNavPlacement,
        dashboardStats,
      });
    } catch (error) {
      logger.error('me handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * GET /api/auth/sessions
   */
  async getSessions(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
        return;
      }

      const sessions = await authService.getActiveSessions(req.user.id);
      sendSuccess(res, sessions);
    } catch (error) {
      logger.error('getSessions handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  /**
   * DELETE /api/auth/sessions/:sessionId
   */
  async revokeSession(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
        return;
      }

      const { sessionId } = req.params as Record<string, string>;

      // Verify this session belongs to the current user
      const { Session } = await import('../models/Session');
      const session = await Session.findOne({
        sessionId,
        userId: req.user.id,
      });

      if (!session) {
        sendError(res, 404, 'SESSION_NOT_FOUND', 'Session not found');
        return;
      }

      await authService.logout(sessionId, req.user.id);
      sendSuccess(res, { message: 'Session revoked' });
    } catch (error) {
      logger.error('revokeSession handler error', { error: (error as Error).message });
      sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }
}

export const authController = new AuthController();
