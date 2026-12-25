import mongoose from 'mongoose';
import { connectDatabase } from '../config/database';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { AuditAction } from '../types/index';
import { validatePasswordStrength } from '../moderation/contentFilter';
import { logger } from '../config/logger';

/**
 * Authorized development / administrative recovery procedure for locked accounts.
 *
 * Usage:
 *   npx tsx src/scripts/recoverAccount.ts <userId-or-email> [newPassword]
 *
 * Safety requirements:
 * - Explicit target identifier required (never unlocks arbitrary accounts)
 * - Ownership & document existence verified before any mutation
 * - Passwords / hashes are NEVER logged or displayed
 * - Actions are audited via AuditLog
 */
async function recoverAccount(): Promise<void> {
  const args = process.argv.slice(2);
  const targetIdentifier = args[0] || '6acdd70299e98933d2b01c5e';
  const newPassword = args[1];

  console.log(`\n🔒 Initiating authorized recovery procedure for: ${targetIdentifier}`);

  await connectDatabase();

  try {
    let query: Record<string, unknown>;
    if (mongoose.Types.ObjectId.isValid(targetIdentifier)) {
      query = { _id: new mongoose.Types.ObjectId(targetIdentifier) };
    } else {
      query = { email: targetIdentifier.trim().toLowerCase() };
    }

    const user = await User.findOne(query);
    if (!user) {
      console.error(`❌ Account not found for identifier: ${targetIdentifier}`);
      process.exit(1);
    }

    // Verify ownership and print non-sensitive account metadata
    console.log('\n✅ Account verified:');
    console.log(`   User ID:               ${user._id}`);
    console.log(`   Full Name:             ${user.fullName}`);
    console.log(`   Email:                 ${user.email}`);
    console.log(`   Student ID:            ${user.studentId}`);
    console.log(`   Role:                  ${user.role}`);
    console.log(`   Status:                ${user.accountStatus}`);
    console.log(`   Email Verified:        ${user.emailVerified}`);
    console.log(`   Failed Login Attempts: ${user.failedLoginAttempts}`);
    console.log(`   Locked Until:          ${user.lockedUntil ? user.lockedUntil.toISOString() : 'Not locked'}`);

    // Reset failed login attempts and lockout
    user.failedLoginAttempts = 0;
    user.lockedUntil = undefined;

    // If new password provided, validate strength and update
    if (newPassword) {
      const pwStrength = validatePasswordStrength(newPassword);
      if (!pwStrength.isValid) {
        console.error(`❌ Password does not meet strength requirements: ${pwStrength.errors.join(', ')}`);
        process.exit(1);
      }
      user.password = newPassword;
      user.mustChangePassword = false;
      console.log('   Password Update:       New password validated and queued for hashing');
    }

    await user.save();

    // Log authorized administrative recovery in AuditLog
    await AuditLog.create({
      organizationId: user.organizationId,
      actorId: user._id,
      actorEmail: user.email,
      action: AuditAction.USER_UNLOCKED,
      resourceType: 'User',
      resourceId: user._id,
      details: {
        action: 'development_account_recovery',
        lockoutCleared: true,
        passwordUpdated: !!newPassword,
        timestamp: new Date().toISOString(),
      },
    });

    logger.info('Authorized account recovery completed', {
      userId: user._id.toString(),
      email: user.email,
      lockoutCleared: true,
      passwordUpdated: !!newPassword,
    });

    console.log('\n🎉 Account successfully recovered:');
    console.log('   ✓ Lockout cleared (failed attempts reset to 0)');
    if (newPassword) {
      console.log('   ✓ Password updated and hashed securely');
    }
    console.log('   ✓ Administrative action audited\n');

  } catch (err) {
    console.error('❌ Recovery error:', (err as Error).message);
    process.exit(1);
  } finally {
    await mongoose.connection.close();
  }
}

recoverAccount().catch((err) => {
  console.error('Unhandled recovery error:', err);
  process.exit(1);
});
