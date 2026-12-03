// WA Transport — OTP email sending via Gmail SMTP.
//
// IMPORTANT — email direction, do not mix these up:
//   * OUTBOUND (OTP codes to customers/drivers): Gmail SMTP only, via the
//     env vars SMTP_USER / SMTP_PASS (Gmail app password) / SMTP_FROM.
//     This is the ONLY way the backend sends mail today.
//   * Cloudflare Email Routing is INBOUND ONLY: it forwards mail that
//     arrives at watransport.com.au addresses to a real inbox. It cannot
//     send OTP emails, so it is never used here.
//   * Later: Amazon SES (email) / SNS (SMS) — Faraz creates those accounts
//     himself when ready. Until then, Gmail SMTP stays the sender.
// No credential is ever hardcoded or logged here.

const nodemailer = require('nodemailer');

let transporter = null;

function isConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (transporter) return transporter;
  if (!isConfigured()) return null;
  // Timeouts are essential: without them a stuck SMTP connection hangs the
  // OTP request forever (seen 3 Dec 2026: request-otp timed out at 30s and
  // 60s with no response and no email delivered). Fail fast instead so the
  // exact error lands in the Render logs.
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return transporter;
}

/** Send a 6-digit OTP. Returns { sent: true } or { sent: false, error }. */
async function sendOtpEmail(to, code) {
  const tx = getTransporter();
  if (!tx) {
    return { sent: false, error: 'Email sending is not configured yet (SMTP_USER / SMTP_PASS missing in Render).' };
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  try {
    await tx.sendMail({
      from: `WA Transport <${from}>`,
      to,
      subject: `Your WA Transport code is ${code}`,
      text: `Your WA Transport sign-in code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      html: `<p>Your WA Transport sign-in code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;">${code}</p><p>It expires in 10 minutes. If you did not request this, ignore this email.</p>`,
    });
    return { sent: true };
  } catch (err) {
    // Log the failure reason, never the code or any credential.
    console.error('[wa-transport] OTP email failed:', err && err.message ? err.message : err);
    return { sent: false, error: 'Could not send the email. Check the Gmail SMTP settings in Render and try again.' };
  }
}

module.exports = { isConfigured, sendOtpEmail };
