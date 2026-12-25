import { Router } from 'express';
import { authController } from '../controllers/authController';
import { authenticate, requireAuth } from '../middleware/auth';
import { validate } from '../validators/validate';
import { Organization } from '../models/Organization';
import {
  loginRateLimit,
  registrationRateLimit,
  passwordResetRateLimit,
} from '../middleware/rateLimiter';
import {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../validators/schemas';

const router = Router();

// Public: list organizations for registration dropdown
router.get('/organizations', async (req, res) => {
  try {
    const orgs = await Organization.find({ isActive: true })
      .select('_id name shortName')
      .sort({ name: 1 }) // alphabetical order
      .lean();
    res.json({ success: true, data: orgs });
  } catch {
    res.status(500).json({ success: false, error: { message: 'Failed to load organizations' } });
  }
});

// Registration
router.post('/register', registrationRateLimit, validate(registerSchema), authController.register.bind(authController));

// Login / Auth
router.post('/login', loginRateLimit, validate(loginSchema), authController.login.bind(authController));
router.post('/refresh', authController.refreshTokens.bind(authController));
router.post('/logout', authenticate, authController.logout.bind(authController));
router.post('/logout-all', authenticate, authController.logoutAll.bind(authController));

// Password management
router.post('/forgot-password', passwordResetRateLimit, validate(forgotPasswordSchema), authController.forgotPassword.bind(authController));
router.post('/reset-password', passwordResetRateLimit, validate(resetPasswordSchema), authController.resetPassword.bind(authController));
router.post('/change-password', authenticate, validate(changePasswordSchema), authController.changePassword.bind(authController));

// Current user
router.get('/me', authenticate, authController.me.bind(authController));

// Sessions
router.get('/sessions', authenticate, authController.getSessions.bind(authController));
router.delete('/sessions/:sessionId', authenticate, authController.revokeSession.bind(authController));

export default router;
