import { Resend } from 'resend';
import { config } from '../config/env';
import { logger } from '../config/logger';

let _resend: Resend | null = null;

function getResendClient(): Resend {
  if (!_resend) {
    if (!config.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is not configured. Set it in your .env file.');
    }
    _resend = new Resend(config.RESEND_API_KEY);
  }
  return _resend;
}

async function sendEmail({ to, subject, html }: { to: string; subject: string; html: string }): Promise<void> {
  const resend = getResendClient();
  const { data, error } = await resend.emails.send({
    from: config.MAIL_FROM || 'onboarding@resend.dev',
    to,
    subject,
    html,
  });

  if (error) {
    logger.error('Resend email delivery failed', {
      subject,
      to: to.substring(0, 3) + '***',
      resendError: error,
    });
    throw new Error('Unable to send email');
  }

  logger.info('Email sent via Resend', { id: data?.id, to: to.substring(0, 3) + '***', subject });
}

function buildWelcomeHtml(name: string, orgName: string): string {
  const year = new Date().getFullYear();
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>Welcome to ClassVibe</title></head>'
    + '<body style="margin:0;padding:0;background:#09090b;font-family:-apple-system,sans-serif;">'
    + '<table width="100%" cellpadding="0" cellspacing="0" style="background:#09090b;padding:40px 0;"><tr><td align="center">'
    + '<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#141418;border:1px solid #2a2a3d;border-radius:16px;overflow:hidden;">'
    + '<tr><td style="background:linear-gradient(135deg,#1e1b4b 0%,#312e81 100%);padding:32px 40px;border-bottom:1px solid #3730a3;text-align:center;">'
    + '<h1 style="margin:0;font-size:22px;font-weight:700;color:#e0e7ff;">Welcome to ClassVibe!</h1>'
    + '<p style="margin:8px 0 0;font-size:13px;color:#6366f1;">Connect. Chat. Belong.</p>'
    + '</td></tr>'
    + '<tr><td style="padding:36px 40px;">'
    + '<p style="margin:0 0 16px;font-size:15px;color:#cbd5e1;">Hi <strong>' + name + '</strong>,</p>'
    + '<p style="margin:0 0 20px;font-size:14px;color:#94a3b8;line-height:1.6;">You have joined <strong style="color:#818cf8;">' + orgName + '</strong> on ClassVibe. Connect with classmates, chat in course rooms, and find your campus community.</p>'
    + '<p style="margin:0;font-size:13px;color:#475569;">Stay curious. Stay connected.</p>'
    + '</td></tr>'
    + '<tr><td style="background:#0f0f12;border-top:1px solid #1f1f2e;padding:20px 40px;text-align:center;">'
    + '<p style="margin:0;font-size:12px;color:#334155;">&copy; ' + year + ' ClassVibe. All rights reserved.</p>'
    + '</td></tr></table></td></tr></table></body></html>';
}

function buildPasswordResetHtml(): string {
  const year = new Date().getFullYear();
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>Password Reset — ClassVibe</title></head>'
    + '<body style="margin:0;padding:0;background:#09090b;font-family:-apple-system,sans-serif;">'
    + '<table width="100%" cellpadding="0" cellspacing="0" style="background:#09090b;padding:40px 0;"><tr><td align="center">'
    + '<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#141418;border:1px solid #f59e0b55;border-radius:16px;overflow:hidden;">'
    + '<tr><td style="background:linear-gradient(135deg,#1e1b4b 0%,#1a0d00 100%);padding:32px 40px;border-bottom:1px solid #f59e0b33;text-align:center;">'
    + '<h1 style="margin:0;font-size:22px;font-weight:700;color:#fef3c7;">Password Reset Successful</h1>'
    + '<p style="margin:8px 0 0;font-size:13px;color:#78716c;">ClassVibe</p>'
    + '</td></tr>'
    + '<tr><td style="padding:36px 40px;">'
    + '<p style="margin:0 0 16px;font-size:14px;color:#94a3b8;line-height:1.6;">Your password has been reset. If you did not do this, contact support immediately.</p>'
    + '<p style="margin:0;font-size:13px;color:#78716c;">Never share your password. Our team will never ask for it.</p>'
    + '</td></tr>'
    + '<tr><td style="background:#0f0f12;border-top:1px solid #1f1f2e;padding:20px 40px;text-align:center;">'
    + '<p style="margin:0;font-size:12px;color:#334155;">&copy; ' + year + ' ClassVibe. All rights reserved.</p>'
    + '</td></tr></table></td></tr></table></body></html>';
}

class EmailService {
  async sendSecurityAlert(email: string, message: string, ipAddress?: string): Promise<void> {
    const subject = 'ClassVibe — Security Alert';
    const year = new Date().getFullYear();
    const html = '<!DOCTYPE html><html lang="en"><body style="margin:0;padding:40px 16px;background:#09090b;">'
      + '<div style="max-width:520px;margin:0 auto;background:#141418;border:1px solid #ef444455;border-radius:12px;padding:32px;">'
      + '<h1 style="color:#ef4444;font-size:24px;margin:0 0 16px;">Security Alert</h1>'
      + '<p style="color:#94a3b8;margin:0 0 12px;">' + message + '</p>'
      + (ipAddress ? '<p style="color:#64748b;font-size:13px;">IP: ' + ipAddress + '</p>' : '')
      + '<p style="color:#334155;font-size:12px;margin:24px 0 0;">&copy; ' + year + ' ClassVibe</p>'
      + '</div></body></html>';

    if (config.NODE_ENV === 'development' && !config.RESEND_API_KEY) {
      logger.info('📧 [DEV] Security Alert', { to: email.substring(0, 3) + '***', message });
      return;
    }
    await sendEmail({ to: email, subject, html });
  }

  async sendWelcomeEmail(email: string, name: string, orgName: string): Promise<void> {
    const subject = 'Welcome to ClassVibe — ' + orgName;
    const html = buildWelcomeHtml(name, orgName);

    if (config.NODE_ENV === 'development' && !config.RESEND_API_KEY) {
      logger.info('📧 [DEV] Welcome Email', { to: email.substring(0, 3) + '***', name, orgName });
      return;
    }
    await sendEmail({ to: email, subject, html });
  }

  async sendPasswordResetConfirmation(email: string): Promise<void> {
    const subject = 'ClassVibe — Password Reset Successful';
    const html = buildPasswordResetHtml();

    if (config.NODE_ENV === 'development' && !config.RESEND_API_KEY) {
      logger.info('📧 [DEV] Password Reset Confirmation', { to: email.substring(0, 3) + '***' });
      return;
    }
    await sendEmail({ to: email, subject, html });
  }
}

export const emailService = new EmailService();
