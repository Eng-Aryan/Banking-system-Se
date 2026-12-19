// Sends the password-reset e-mail. Without SMTP settings (demo / local use) the link is printed to the server log.
import { env } from '../config/env.js';

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function sendResetMail(to, name, link) {
  if (!env.smtpHost) { console.log(`[mail] SMTP not configured. Password reset link for ${to}: ${link}`); return; }
  const { default: nodemailer } = await import('nodemailer');
  const transport = nodemailer.createTransport({ host: env.smtpHost, port: env.smtpPort, secure: env.smtpPort === 465,
    auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPass } : undefined });
  await transport.sendMail({
    from: env.mailFrom, to, subject: 'Reset your password',
    text: `Hi ${name},\n\nUse this link to choose a new password (valid for 15 minutes, one use only):\n${link}\n\nIf you did not ask for this, ignore this e-mail: your password has not changed.`,
    html: `<p>Hi ${esc(name)},</p><p><a href="${esc(link)}">Choose a new password</a> (valid for 15 minutes, one use only).</p><p>If you did not ask for this, ignore this e-mail: your password has not changed.</p>`,
  });
}
