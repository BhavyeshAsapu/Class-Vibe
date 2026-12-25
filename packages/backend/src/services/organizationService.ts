import { User } from '../models/User';
import { UserRole, AccountStatus } from '../types/index';
import { config } from '../config/env';
import { logger } from '../config/logger';

/**
 * Idempotently ensures the initial admin account exists.
 * Uses INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD env vars.
 * Only creates admin if NO admin user exists yet.
 */
export async function ensureInitialAdmin(): Promise<void> {
  try {
    // Check if admin already exists (by email or role)
    const email = config.INITIAL_ADMIN_EMAIL;
    if (!email) {
      logger.warn('INITIAL_ADMIN_EMAIL not set — skipping admin bootstrap');
      return;
    }

    // First try to find existing admin by email and upgrade their role
    const existingByEmail = await User.findOne({ email: email.toLowerCase() });
    if (existingByEmail) {
      if (existingByEmail.role !== UserRole.ADMIN) {
        existingByEmail.role = UserRole.ADMIN;
        existingByEmail.accountStatus = AccountStatus.ACTIVE;
        existingByEmail.emailVerified = true;
        await existingByEmail.save();
        logger.info('Upgraded existing user to admin', { email });
      } else {
        logger.info('Admin already exists — skipping bootstrap');
      }
      return;
    }

    // Check if any admin exists by role
    const existingAdmin = await User.findOne({ role: UserRole.ADMIN });
    if (existingAdmin) {
      logger.info('Admin already exists — skipping bootstrap');
      return;
    }

    const password = config.INITIAL_ADMIN_PASSWORD;
    if (!password) {
      logger.warn('INITIAL_ADMIN_PASSWORD not set — skipping admin bootstrap');
      return;
    }

    await User.create({
      fullName:      'ClassVibe Administrator',
      email:         email.toLowerCase(),
      password,
      role:          UserRole.ADMIN,
      accountStatus: AccountStatus.ACTIVE,
      emailVerified: true,
      mustChangePassword: false,
    });

    logger.info('Initial admin account created', { email });
  } catch (err: any) {
    // Duplicate key = admin already exists
    if (err.code === 11000) {
      logger.info('Admin already exists (duplicate key) — skipping bootstrap');
      return;
    }
    throw err;
  }
}
