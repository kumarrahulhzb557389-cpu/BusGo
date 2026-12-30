const nodemailer = require('nodemailer');

let cachedTransporter = null;
let cachedEtherealAccount = null;

/**
 * Determine if SMTP email delivery is configured in environment variables
 */
function isEmailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/**
 * Get or initialize nodemailer transporter
 */
async function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (isEmailConfigured()) {
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;

    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });

    return cachedTransporter;
  }

  // If in automated testing or dev with ethereal enabled
  if (process.env.ENABLE_ETHEREAL_TEST_EMAIL === 'true' || process.env.NODE_ENV === 'test') {
    try {
      if (!cachedEtherealAccount) {
        cachedEtherealAccount = await nodemailer.createTestAccount();
      }

      cachedTransporter = nodemailer.createTransport({
        host: cachedEtherealAccount.smtp.host,
        port: cachedEtherealAccount.smtp.port,
        secure: cachedEtherealAccount.smtp.secure,
        auth: {
          user: cachedEtherealAccount.user,
          pass: cachedEtherealAccount.pass
        }
      });

      return cachedTransporter;
    } catch (err) {
      console.warn('[EMAIL_SERVICE] Failed to initialize Ethereal test account:', err.message);
      return null;
    }
  }

  return null;
}

/**
 * Send real account verification email with secure single-use expiring token
 */
async function sendVerificationEmail(toEmail, toName, token) {
  const transporter = await getTransporter();
  const configured = isEmailConfigured() || Boolean(cachedEtherealAccount);

  if (!transporter) {
    return {
      success: false,
      configured: false,
      error: 'Email delivery service is not configured. (Missing SMTP credentials in .env)'
    };
  }

  const baseUrl = process.env.APP_BASE_URL || 'http://localhost:5000';
  const verifyUrl = `${baseUrl}/#verify-email?token=${encodeURIComponent(token)}`;
  const directApiUrl = `${baseUrl}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
  const fromAddress = process.env.SMTP_FROM || 'BusGo Transit Security <noreply@busgo.cloud>';

  const subject = 'Verify your BusGo account';
  const textContent = `Hello ${toName || 'Passenger'},\n\n` +
    `Welcome to BusGo! Please verify your email address to activate your account and access ticket booking and digital bus passes.\n\n` +
    `Verification Link: ${verifyUrl}\n` +
    `Or confirm directly: ${directApiUrl}\n\n` +
    `This verification link will expire in 24 hours and can only be used once.\n\n` +
    `If you did not create a BusGo account, please ignore this email.\n\n` +
    `Safe travels,\nThe BusGo Team`;

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;color:#1e293b;background:#f8fafc;padding:24px;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;padding:32px;box-shadow:0 4px 12px rgba(0,0,0,0.05);">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:20px;">
          <div style="width:36px;height:36px;border-radius:10px;background:#173863;color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:18px;">B</div>
          <span style="font-size:20px;font-weight:700;color:#0f172a;letter-spacing:-0.03em;">BusGo</span>
        </div>
        <h2 style="font-size:20px;font-weight:600;color:#0f172a;margin-top:0;">Verify Your Email Address</h2>
        <p style="font-size:15px;color:#334155;">Hello <b>${toName || 'Passenger'}</b>,</p>
        <p style="font-size:14px;color:#475569;">Thank you for registering on <b>BusGo</b>. To secure your account and activate bus booking and digital pass management, please verify your email address.</p>
        <div style="margin:28px 0;text-align:center;">
          <a href="${verifyUrl}" style="background:#173863;color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:10px;font-weight:600;font-size:15px;display:inline-block;">Verify Email Address</a>
        </div>
        <p style="font-size:13px;color:#64748b;">Or copy and paste this verification URL into your browser:<br>
          <a href="${verifyUrl}" style="color:#2563eb;word-break:break-all;">${verifyUrl}</a>
        </p>
        <div style="margin-top:28px;padding-top:20px;border-top:1px solid #f1f5f9;font-size:12px;color:#94a3b8;">
          <p style="margin:0;">This single-use link expires in 24 hours. If you did not create a BusGo account, please disregard this email.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      text: textContent,
      html: htmlContent
    });

    const previewUrl = cachedEtherealAccount ? nodemailer.getTestMessageUrl(info) : null;

    return {
      success: true,
      configured: true,
      messageId: info.messageId,
      previewUrl
    };
  } catch (err) {
    console.error('[EMAIL_SERVICE] Verification email delivery failed:', err.message);
    return {
      success: false,
      configured: true,
      error: `Email delivery failed: ${err.message}`
    };
  }
}

/**
 * Send real password reset email with secure single-use expiring token
 */
async function sendPasswordResetEmail(toEmail, toName, token) {
  const transporter = await getTransporter();
  const configured = isEmailConfigured() || Boolean(cachedEtherealAccount);

  if (!transporter) {
    return {
      success: false,
      configured: false,
      error: 'Email delivery service is not configured. (Missing SMTP credentials in .env)'
    };
  }

  const baseUrl = process.env.APP_BASE_URL || 'http://localhost:5000';
  const resetUrl = `${baseUrl}/?reset_token=${encodeURIComponent(token)}`;
  const fromAddress = process.env.SMTP_FROM || 'BusGo Security <noreply@busgo.cloud>';

  const subject = 'Reset your BusGo password';
  const textContent = `Hello ${toName || 'Passenger'},\n\n` +
    `We received a request to reset the password for your BusGo account.\n\n` +
    `Reset your password here: ${resetUrl}\n\n` +
    `This single-use link is valid for 1 hour. If you did not request a password reset, you can safely ignore this email; your password remains unchanged.\n\n` +
    `Best regards,\nThe BusGo Security Team`;

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.6;color:#1e293b;background:#f8fafc;padding:24px;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;padding:32px;box-shadow:0 4px 12px rgba(0,0,0,0.05);">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:20px;">
          <div style="width:36px;height:36px;border-radius:10px;background:#173863;color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:18px;">B</div>
          <span style="font-size:20px;font-weight:700;color:#0f172a;letter-spacing:-0.03em;">BusGo</span>
        </div>
        <h2 style="font-size:20px;font-weight:600;color:#0f172a;margin-top:0;">Reset Your Password</h2>
        <p style="font-size:15px;color:#334155;">Hello <b>${toName || 'Passenger'}</b>,</p>
        <p style="font-size:14px;color:#475569;">We received a request to reset your password. Click the button below to choose a new password for your account.</p>
        <div style="margin:28px 0;text-align:center;">
          <a href="${resetUrl}" style="background:#dc2626;color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:10px;font-weight:600;font-size:15px;display:inline-block;">Reset Password</a>
        </div>
        <p style="font-size:13px;color:#64748b;">Or copy and paste this reset URL into your browser:<br>
          <a href="${resetUrl}" style="color:#2563eb;word-break:break-all;">${resetUrl}</a>
        </p>
        <div style="margin-top:28px;padding-top:20px;border-top:1px solid #f1f5f9;font-size:12px;color:#94a3b8;">
          <p style="margin:0;">This single-use link will expire in 1 hour. If you did not request this change, you can safely ignore this email.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      text: textContent,
      html: htmlContent
    });

    const previewUrl = cachedEtherealAccount ? nodemailer.getTestMessageUrl(info) : null;

    return {
      success: true,
      configured: true,
      messageId: info.messageId,
      previewUrl
    };
  } catch (err) {
    console.error('[EMAIL_SERVICE] Password reset email delivery failed:', err.message);
    return {
      success: false,
      configured: true,
      error: `Email delivery failed: ${err.message}`
    };
  }
}

module.exports = {
  isEmailConfigured,
  sendVerificationEmail,
  sendPasswordResetEmail
};
