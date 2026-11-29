const axios = require('axios');
const nodemailer = require('nodemailer');

const SENDER_EMAIL = process.env.SMTP_USER || 'techveda68@gmail.com';
const SENDER_NAME = process.env.SMTP_FROM_NAME || 'AgriSathi Smart Farming';

function createTransporter() {
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD;
  if (!pass) {
    const err = new Error(
      `Email service is not configured. Please set EMAIL_WEBHOOK_URL, BREVO_API_KEY, or SMTP_PASS.`
    );
    err.statusCode = 503;
    throw err;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '465', 10),
    secure: (process.env.SMTP_PORT || '465') === '465',
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: {
      user: SENDER_EMAIL,
      pass
    }
  });
}

async function sendEmail({ to, subject, text, html }) {
  // 1. Google Apps Script / HTTPS Email Webhook (works on Railway Free/Trial over port 443)
  if (process.env.EMAIL_WEBHOOK_URL) {
    await axios.post(
      process.env.EMAIL_WEBHOOK_URL,
      { to, subject, text, html, senderName: SENDER_NAME },
      { timeout: 15000 }
    );
    return;
  }

  // 2. Brevo HTTPS API (works on Railway Free/Trial over port 443)
  let brevoApiErr = null;
  if (process.env.BREVO_API_KEY) {
    try {
      await axios.post(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: { name: SENDER_NAME, email: process.env.BREVO_SENDER_EMAIL || SENDER_EMAIL },
          to: [{ email: to }],
          subject,
          textContent: text,
          htmlContent: html
        },
        {
          headers: {
            'api-key': process.env.BREVO_API_KEY,
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );
      return;
    } catch (err) {
      const brevoMsg = err.response?.data?.message || err.message;
      brevoApiErr = new Error(`Brevo email error: ${brevoMsg}`);
      brevoApiErr.statusCode = err.response?.status === 401 ? 503 : (err.response?.status || 500);
      if (!process.env.BREVO_SMTP_KEY) {
        throw brevoApiErr;
      }
    }
  }

  // 2b. Brevo SMTP fallback (port 2525, then 587)
  if (process.env.BREVO_SMTP_KEY) {
    const smtpUser = process.env.BREVO_SMTP_USER || SENDER_EMAIL;
    const senderAddr = process.env.BREVO_SENDER_EMAIL || SENDER_EMAIL;
    for (const port of [2525, 587]) {
      try {
        const brevoTransporter = nodemailer.createTransport({
          host: 'smtp-relay.brevo.com',
          port,
          secure: false,
          connectionTimeout: 5000,
          greetingTimeout: 5000,
          socketTimeout: 6000,
          auth: {
            user: smtpUser,
            pass: process.env.BREVO_SMTP_KEY
          }
        });
        await brevoTransporter.sendMail({
          from: `"${SENDER_NAME}" <${senderAddr}>`,
          to,
          subject,
          text,
          html
        });
        return;
      } catch (smtpErr) {
        // try next port
        brevoApiErr = brevoApiErr || smtpErr;
      }
    }
    throw brevoApiErr;
  }

  // 3. Direct SMTP fallback (works locally or on paid Railway plans where ports 465/587 are open)
  const transporter = createTransporter();
  try {
    await transporter.sendMail({
      from: `"${SENDER_NAME}" <${SENDER_EMAIL}>`,
      to,
      subject,
      text,
      html
    });
  } catch (err) {
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED' || err.code === 'ESOCKET') {
      const blockedErr = new Error(
        'SMTP ports (465/587) are blocked by the cloud host. Configure EMAIL_WEBHOOK_URL or BREVO_API_KEY (HTTPS) to send emails.'
      );
      blockedErr.statusCode = 503;
      throw blockedErr;
    }
    throw err;
  }
}

async function sendRegistrationOtpEmail(toEmail, name, otp) {
  const displayName = name || 'Farmer';
  await sendEmail({
    to: toEmail,
    subject: 'AgriSathi - Verify Your Email (OTP)',
    text: `Hello ${displayName},\n\nYour AgriSathi registration verification OTP is: ${otp}\n\nThis OTP is valid for 10 minutes. Do not share it with anyone.\n\nRegards,\nAgriSathi Team`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #166534; margin-top: 0;">AgriSathi Email Verification</h2>
        <p style="color: #374151; font-size: 15px;">Hello <strong>${displayName}</strong>,</p>
        <p style="color: #374151; font-size: 15px;">Thank you for registering on AgriSathi. Use the OTP below to verify your email address and activate your account:</p>
        <div style="margin: 24px 0; padding: 16px; background: #f0fdf4; border: 1px dashed #16a34a; border-radius: 8px; text-align: center;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #15803d;">${otp}</span>
        </div>
        <p style="color: #6b7280; font-size: 13px;">This OTP is valid for <strong>10 minutes</strong>. If you did not request this, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
        <p style="color: #9ca3af; font-size: 12px; margin: 0;">Sent by AgriSathi (${SENDER_EMAIL})</p>
      </div>
    `
  });
}

async function sendPasswordResetOtpEmail(toEmail, name, otp) {
  const displayName = name || 'Farmer';
  await sendEmail({
    to: toEmail,
    subject: 'AgriSathi - Password Reset OTP',
    text: `Hello ${displayName},\n\nYour AgriSathi password reset OTP is: ${otp}\n\nThis OTP is valid for 10 minutes. If you did not request a password reset, please ignore this email.\n\nRegards,\nAgriSathi Team`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #166534; margin-top: 0;">AgriSathi Password Reset</h2>
        <p style="color: #374151; font-size: 15px;">Hello <strong>${displayName}</strong>,</p>
        <p style="color: #374151; font-size: 15px;">We received a request to reset your AgriSathi account password. Enter the OTP below to set a new password:</p>
        <div style="margin: 24px 0; padding: 16px; background: #fefce8; border: 1px dashed #ca8a04; border-radius: 8px; text-align: center;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #854d0e;">${otp}</span>
        </div>
        <p style="color: #6b7280; font-size: 13px;">This OTP is valid for <strong>10 minutes</strong>. If you did not request a password reset, your account remains safe.</p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
        <p style="color: #9ca3af; font-size: 12px; margin: 0;">Sent by AgriSathi (${SENDER_EMAIL})</p>
      </div>
    `
  });
}

module.exports = {
  SENDER_EMAIL,
  sendRegistrationOtpEmail,
  sendPasswordResetOtpEmail
};
