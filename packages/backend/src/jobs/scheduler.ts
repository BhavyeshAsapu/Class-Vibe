import cron from 'node-cron';
import { AcademicHelpRequest } from '../models/AcademicHelpRequest';
import { Notification } from '../models/Notification';
import { Session } from '../models/Session';
import { AcademicHelpStatus } from '../types/index';
import { logger } from '../config/logger';

/**
 * Background jobs for ClassVibe
 */

export function startBackgroundJobs(): void {
  // === Session Cleanup (every hour) ===
  cron.schedule('0 * * * *', async () => {
    try {
      const result = await Session.deleteMany({
        $or: [
          { expiresAt: { $lt: new Date() } },
          { isValid: false, updatedAt: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
        ],
      });
      if (result.deletedCount > 0) {
        logger.info(`[Job] Session cleanup: ${result.deletedCount} expired sessions deleted`);
      }
    } catch (err) {
      logger.error('[Job] Session cleanup failed:', err);
    }
  });

  // === Academic Help Request Expiration (every 15 minutes) ===
  // Pending requests older than 48 hours auto-cancel
  cron.schedule('*/15 * * * *', async () => {
    try {
      const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
      const result = await AcademicHelpRequest.updateMany(
        {
          status: AcademicHelpStatus.PENDING,
          createdAt: { $lt: cutoff },
        },
        { status: AcademicHelpStatus.CANCELLED }
      );
      if (result.modifiedCount > 0) {
        logger.info(`[Job] Academic help cleanup: ${result.modifiedCount} requests auto-cancelled`);
      }
    } catch (err) {
      logger.error('[Job] Academic help cleanup failed:', err);
    }
  });

  // === Notification Cleanup (daily at 2am) ===
  cron.schedule('0 2 * * *', async () => {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const result = await Notification.deleteMany({
        isRead: true,
        isSecurity: false,
        createdAt: { $lt: thirtyDaysAgo },
      });
      if (result.deletedCount > 0) {
        logger.info(`[Job] Notification cleanup: ${result.deletedCount} old notifications deleted`);
      }
    } catch (err) {
      logger.error('[Job] Notification cleanup failed:', err);
    }
  });

  logger.info('✅ Background jobs started');
}
