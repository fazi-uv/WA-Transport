// WA Transport — OTP email sending.
//
// OUTBOUND (OTP codes to customers/drivers) — two paths, in order:
//   1. Brevo HTTP API (preferred): POST https://api.brevo.com/v3/smtp/email
//      with BREVO_API_KEY. This is a plain HTTPS call (port 443), so it
//      works on Render's Free plan, which BLOCKS outbound SMTP on ports
//      25/465/587 — that block is why Gmail SMTP times out from Render.
//      The sender address must be a verified sender in the Brevo account.
//   2. Gmail SMTP (fallback): nodemailer to smtp.gmail.com, via the env
//      vars SMTP_USER / SMTP_PASS (Gmail app password) / SMTP_FROM.
//      Used when BREVO_API_KEY is not set, or when the Brevo call fails.
//      It only works from a host that allows outbound SMTP (e.g. a paid
//      Render plan) — on Render Free it times out.
//   * Cloudflare Email Routing is INBOUND ONLY: it forwards mail that
//     arrives at watransport.com.au addresses to a real inbox. It cannot
//     send OTP emails, so it is never used here.
//   * Later: Amazon SES (email) / SNS (SMS) — Faraz creates those accounts
//     himself when ready.
// No credential is ever hardcoded or logged here.

const nodemailer = require('nodemailer');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_TIMEOUT_MS = 15000;

let transporter = null;

function hasBrevo() {
  return Boolean(process.env.BREVO_API_KEY);
}

function hasGmail() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function isConfigured() {
  return hasBrevo() || hasGmail();
}

/** 'brevo-api' | 'gmail-smtp' | null — what the next OTP send would use. */
function getEmailSender() {
  if (hasBrevo()) return 'brevo-api';
  if (hasGmail()) return 'gmail-smtp';
  return null;
}

function getTransporter() {
  if (transporter) return transporter;
  if (!hasGmail()) return null;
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

/** Send one OTP email through the Brevo HTTP API. */
async function sendViaBrevo(to, code, from) {
  const subject = `Your WA Transport code is ${code}`;
  const text = `Your WA Transport sign-in code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`;
  const html = `<p>Your WA Transport sign-in code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;">${code}</p><p>It expires in 10 minutes. If you did not request this, ignore this email.</p>`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BREVO_TIMEOUT_MS);
  try {
    const res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'WA Transport', email: from },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('[wa-transport] Brevo send failed:', res.status, detail.slice(0, 200));
      return { sent: false, error: 'Could not send the email. Check the Brevo API key and sender email in Render and try again.' };
    }
    return { sent: true };
  } catch (err) {
    // Network error / timeout — never the code or any credential.
    console.error('[wa-transport] Brevo send failed:', err && err.message ? err.message : err);
    return { sent: false, error: 'Could not send the email. Check the Brevo API key and sender email in Render and try again.' };
  } finally {
    clearTimeout(timer);
  }
}

/** Send one OTP email through Gmail SMTP (fallback path). */
async function sendViaGmail(to, code, from) {
  const tx = getTransporter();
  if (!tx) {
    return { sent: false, error: 'Email sending is not configured yet (SMTP_USER / SMTP_PASS missing in Render).' };
  }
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

/** Send a 6-digit OTP. Returns { sent: true } or { sent: false, error }. */
async function sendOtpEmail(to, code) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  // Brevo first when its key is set; Gmail SMTP stays as the fallback.
  if (hasBrevo()) {
    if (!from) {
      return { sent: false, error: 'Email sending is not configured yet (SMTP_FROM / SMTP_USER missing in Render).' };
    }
    const viaBrevo = await sendViaBrevo(to, code, from);
    if (viaBrevo.sent) return { sent: true };
    if (hasGmail()) {
      console.error('[wa-transport] Brevo failed, falling back to Gmail SMTP.');
      return sendViaGmail(to, code, from);
    }
    return viaBrevo;
  }
  return sendViaGmail(to, code, from);
}

module.exports = { isConfigured, getEmailSender, sendOtpEmail };
