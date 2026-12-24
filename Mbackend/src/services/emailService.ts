import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { ApiException } from '../common/errors.js';

export type OtpPurpose = 'LOGIN' | 'RESET_PASSWORD';

let cachedTransporter: Transporter | null = null;

function isSmtpConfigured(): boolean {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

function getTransporter(): Transporter {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return cachedTransporter;
}

export async function sendOtpEmail(opts: {
  to: string;
  otp: string;
  purpose: OtpPurpose;
  recipientName?: string;
}): Promise<{ delivery: 'smtp' | 'console' }> {
  const { to, otp, purpose, recipientName } = opts;
  const isReset = purpose === 'RESET_PASSWORD';
  const subject = isReset
    ? `Password Reset OTP: ${otp}`
    : `Your Sign-In OTP: ${otp}`;
  const greeting = recipientName ? `Hi ${recipientName},` : 'Hello,';
  const actionLine = isReset
    ? 'Use this 6-digit OTP to reset your password:'
    : 'Use this 6-digit OTP to sign in to your account:';

  const text = `${greeting}\n\n${actionLine}\n\n${otp}\n\nThis code is valid for 10 minutes. Do not share it with anyone.\n\nIf you did not request this, you can safely ignore this email.`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:10px;color:#111827;">
      <h2 style="margin:0 0 12px;font-size:18px;">${isReset ? 'Reset Your Password' : 'Sign-In Verification Code'}</h2>
      <p style="margin:0 0 14px;font-size:14px;color:#374151;">${greeting}</p>
      <p style="margin:0 0 14px;font-size:14px;color:#374151;">${actionLine}</p>
      <div style="font-size:30px;font-weight:800;letter-spacing:6px;text-align:center;background:#f3f4f6;padding:14px;border-radius:8px;margin:16px 0;color:#111827;">
        ${otp}
      </div>
      <p style="margin:12px 0 0;font-size:12px;color:#6b7280;">Valid for <strong>10 minutes</strong>. Do not share this code with anyone.</p>
    </div>
  `;

  if (!isSmtpConfigured()) {
    if (env.nodeEnv === 'production') {
      throw new ApiException(
        503,
        'EMAIL_NOT_CONFIGURED',
        'Email (SMTP) is not configured on the server. Please configure SMTP_HOST, SMTP_USER, and SMTP_PASS.'
      );
    }
    console.log(JSON.stringify({ event: 'OTP_EMAIL_DEV', to, purpose, otp, expiresInMinutes: 10 }));
    return { delivery: 'console' };
  }

  await getTransporter().sendMail({
    from: env.smtp.from,
    to,
    subject,
    text,
    html,
  });
  return { delivery: 'smtp' };
}
