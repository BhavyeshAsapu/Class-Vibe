import { authController } from '../src/controllers/authController';
import {
  getAccessTokenCookieOptions,
  getRefreshTokenCookieOptions,
  clearAuthCookieOptions,
  clearRefreshTokenCookieOptions,
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '../src/auth/tokenService';
import { Session } from '../src/models/Session';
import { User } from '../src/models/User';
import { UserRole } from '../src/types/index';
import jwt from 'jsonwebtoken';

jest.mock('../src/models/Session');
jest.mock('../src/models/User');
jest.mock('../src/services/authService', () => ({
  authService: {
    login: jest.fn(),
    logout: jest.fn(),
    logoutAll: jest.fn(),
  },
}));

function createMockResponse() {
  const res: any = {
    statusCode: 200,
    cookies: {} as Record<string, { value: string; options?: any }>,
    clearedCookies: [] as Array<{ name: string; options?: any }>,
    jsonBody: null as any,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: any) {
      res.jsonBody = body;
      return res;
    },
    cookie(name: string, value: string, options?: any) {
      res.cookies[name] = { value, options };
      return res;
    },
    clearCookie(name: string, options?: any) {
      res.clearedCookies.push({ name, options });
      delete res.cookies[name];
      return res;
    },
  };
  return res;
}

describe('ClassVibe Authentication & Refresh Bounded Flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Cookie Configuration & Security', () => {
    it('should configure access token cookies with root path and httpOnly', () => {
      const options = getAccessTokenCookieOptions();
      expect(options.httpOnly).toBe(true);
      expect(options.path).toBe('/');
      expect(options.sameSite).toBe('strict');
      expect(options.maxAge).toBe(15 * 60 * 1000);
    });

    it('should configure refresh token cookies restricted to /api/auth/refresh path and httpOnly', () => {
      const options = getRefreshTokenCookieOptions();
      expect(options.httpOnly).toBe(true);
      expect(options.path).toBe('/api/auth/refresh');
      expect(options.sameSite).toBe('strict');
      expect(options.maxAge).toBe(7 * 24 * 60 * 60 * 1000);
    });

    it('should clear refresh token cookie with matching /api/auth/refresh path', () => {
      const options = clearRefreshTokenCookieOptions();
      expect(options.httpOnly).toBe(true);
      expect(options.path).toBe('/api/auth/refresh');
      expect(options.maxAge).toBe(0);
    });

    it('should clear access token cookie with root path', () => {
      const options = clearAuthCookieOptions();
      expect(options.httpOnly).toBe(true);
      expect(options.path).toBe('/');
      expect(options.maxAge).toBe(0);
    });
  });

  describe('1. Signed-out visitor opening login', () => {
    it('GET /api/auth/me returns 401 AUTH_REQUIRED for unauthenticated visitor without crashing', async () => {
      const req: any = { user: undefined };
      const res = createMockResponse();

      await authController.me(req, res);

      expect(res.statusCode).toBe(401);
      expect(res.jsonBody.success).toBe(false);
      expect(res.jsonBody.error.code).toBe('AUTH_REQUIRED');
    });

    it('POST /api/auth/refresh returns 401 NO_REFRESH_TOKEN when no refresh cookie exists', async () => {
      const req: any = { cookies: {} };
      const res = createMockResponse();

      await authController.refreshTokens(req, res);

      expect(res.statusCode).toBe(401);
      expect(res.jsonBody.success).toBe(false);
      expect(res.jsonBody.error.code).toBe('NO_REFRESH_TOKEN');
      expect(res.jsonBody.error.message).toBe('No refresh token provided');
    });
  });

  describe('2. Expired access token with a valid refresh token', () => {
    it('should rotate session and issue new access & refresh tokens with correct cookie paths', async () => {
      const mockPayload = {
        sub: '507f1f77bcf86cd799439011',
        organizationId: '507f191e810c19729de860ea',
        role: UserRole.STUDENT,
        sessionId: 'old-session-uuid',
      };

      // Generate a valid refresh token
      const validRefreshToken = generateRefreshToken(mockPayload);

      const req: any = {
        cookies: {
          [REFRESH_TOKEN_COOKIE]: validRefreshToken,
        },
        ip: '127.0.0.1',
      };
      const res = createMockResponse();

      // Mock database session query
      const mockSession = {
        userId: mockPayload.sub,
        organizationId: mockPayload.organizationId,
        sessionId: mockPayload.sessionId,
        userAgent: 'Jest-Test-Agent',
        isValid: true,
        save: jest.fn().mockResolvedValue(true),
      };

      (Session.findOneAndUpdate as jest.Mock).mockReturnValue({
        select: jest.fn().mockResolvedValue(mockSession),
      });

      (User.findById as jest.Mock).mockResolvedValue({
        _id: mockPayload.sub,
        organizationId: mockPayload.organizationId,
        role: UserRole.STUDENT,
        accountStatus: 'ACTIVE',
      });

      (Session.create as jest.Mock).mockResolvedValue({
        sessionId: 'new-session-uuid',
      });

      await authController.refreshTokens(req, res);

      // Verify old session was atomically invalidated (token rotation)
      expect(Session.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: mockPayload.sessionId, isValid: true }),
        { $set: { isValid: false } },
        { new: false }
      );

      // Verify new session was created in DB
      expect(Session.create).toHaveBeenCalled();

      // Verify response success
      expect(res.statusCode).toBe(200);
      expect(res.jsonBody.success).toBe(true);
      expect(res.jsonBody.data.message).toBe('Token refreshed');

      // Verify both cookies were set with appropriate path options
      expect(res.cookies[ACCESS_TOKEN_COOKIE]).toBeDefined();
      expect(res.cookies[ACCESS_TOKEN_COOKIE].options.path).toBe('/');
      expect(res.cookies[REFRESH_TOKEN_COOKIE]).toBeDefined();
      expect(res.cookies[REFRESH_TOKEN_COOKIE].options.path).toBe('/api/auth/refresh');
    });
  });

  describe('3. Invalid or expired refresh token', () => {
    it('should return 401 REFRESH_FAILED and clear both access and refresh cookies with matching paths', async () => {
      const req: any = {
        cookies: {
          [REFRESH_TOKEN_COOKIE]: 'invalid.malformed.token',
        },
        ip: '127.0.0.1',
      };
      const res = createMockResponse();

      await authController.refreshTokens(req, res);

      expect(res.statusCode).toBe(401);
      expect(res.jsonBody.success).toBe(false);
      expect(res.jsonBody.error.code).toBe('REFRESH_FAILED');

      // Verify cookies are cleared with matching paths
      const clearedAccess = res.clearedCookies.find((c: any) => c.name === ACCESS_TOKEN_COOKIE);
      const clearedRefreshWithPath = res.clearedCookies.find(
        (c: any) => c.name === REFRESH_TOKEN_COOKIE && c.options?.path === '/api/auth/refresh'
      );

      expect(clearedAccess).toBeDefined();
      expect(clearedAccess.options.path).toBe('/');
      expect(clearedRefreshWithPath).toBeDefined();
      expect(clearedRefreshWithPath.options.path).toBe('/api/auth/refresh');
    });

    it('should fail gracefully if session does not exist in DB or was invalidated', async () => {
      const mockPayload = {
        sub: '507f1f77bcf86cd799439011',
        organizationId: '507f191e810c19729de860ea',
        role: UserRole.STUDENT,
        sessionId: 'revoked-session-uuid',
      };

      const validRefreshToken = generateRefreshToken(mockPayload);

      const req: any = {
        cookies: {
          [REFRESH_TOKEN_COOKIE]: validRefreshToken,
        },
        ip: '127.0.0.1',
      };
      const res = createMockResponse();

      // Session not found (already revoked or expired)
      (Session.findOneAndUpdate as jest.Mock).mockReturnValue({
        select: jest.fn().mockResolvedValue(null),
      });

      await authController.refreshTokens(req, res);

      expect(res.statusCode).toBe(401);
      expect(res.jsonBody.error.code).toBe('REFRESH_FAILED');
      expect(res.clearedCookies.length).toBeGreaterThan(0);
    });
  });

  describe('4. Successful login', () => {
    it('POST /api/auth/login sets access and refresh cookies with secure options on successful credentials', async () => {
      const { authService } = jest.requireMock('../src/services/authService');
      authService.login.mockResolvedValue({
        success: true,
        user: {
          id: 'user-abc',
          email: 'student@university.edu',
          role: UserRole.STUDENT,
        },
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      });

      const req: any = {
        body: {
          emailOrStudentId: 'student@university.edu',
          password: 'Password123!',
        },
        headers: {},
      };
      const res = createMockResponse();

      await authController.login(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.jsonBody.success).toBe(true);
      expect(res.jsonBody.data.user.email).toBe('student@university.edu');

      // Verify cookies are set
      expect(res.cookies[ACCESS_TOKEN_COOKIE]).toBeDefined();
      expect(res.cookies[ACCESS_TOKEN_COOKIE].value).toBe('mock-access-token');
      expect(res.cookies[ACCESS_TOKEN_COOKIE].options.path).toBe('/');
      expect(res.cookies[ACCESS_TOKEN_COOKIE].options.httpOnly).toBe(true);

      expect(res.cookies[REFRESH_TOKEN_COOKIE]).toBeDefined();
      expect(res.cookies[REFRESH_TOKEN_COOKIE].value).toBe('mock-refresh-token');
      expect(res.cookies[REFRESH_TOKEN_COOKIE].options.path).toBe('/api/auth/refresh');
      expect(res.cookies[REFRESH_TOKEN_COOKIE].options.httpOnly).toBe(true);
    });
  });

  describe('5. Successful logout & cookie clearing', () => {
    it('POST /api/auth/logout clears both access and refresh cookies properly', async () => {
      const req: any = {
        user: { id: 'user-123', sessionId: 'sess-123' },
      };
      const res = createMockResponse();

      await authController.logout(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.jsonBody.success).toBe(true);

      const clearedRefresh = res.clearedCookies.find(
        (c: any) => c.name === REFRESH_TOKEN_COOKIE && c.options?.path === '/api/auth/refresh'
      );
      expect(clearedRefresh).toBeDefined();
    });
  });
});
