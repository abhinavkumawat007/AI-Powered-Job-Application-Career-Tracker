const nodemailer = require("nodemailer");

class EmailNotConfiguredError extends Error {
  constructor(message = "Transactional email delivery is not configured.") {
    super(message);
    this.name = "EmailNotConfiguredError";
    this.code = "EMAIL_NOT_CONFIGURED";
    this.statusCode = 503;
  }
}

class EmailDeliveryError extends Error {
  constructor(message = "Unable to deliver email right now. Please try again shortly.") {
    super(message);
    this.name = "EmailDeliveryError";
    this.code = "EMAIL_DELIVERY_FAILED";
    this.statusCode = 503;
  }
}

let transportOverride = null;

function setEmailTransportOverride(fnOrTransport) {
  transportOverride = fnOrTransport || null;
}

function resetEmailTransportOverride() {
  transportOverride = null;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveClientUrl(env = process.env) {
  const raw = (env.CLIENT_URL || env.CORS_ALLOWED_ORIGINS?.split(",")[0] || "http://localhost:5173").trim();
  return raw.replace(/\/+$/, "");
}

function isEmailConfigured(env = process.env) {
  if (transportOverride) return true;
  const host = (env.SMTP_HOST || "").trim();
  const user = (env.SMTP_USER || "").trim();
  const pass = (env.SMTP_PASS || "").trim();
  const from = (env.EMAIL_FROM || "").trim();
  return Boolean(host && user && pass && from && host !== "smtp.example.com");
}

function createSmtpTransport(env = process.env) {
  if (!isEmailConfigured(env)) {
    throw new EmailNotConfiguredError(
      "Email verification and recovery delivery is unavailable because SMTP credentials are not configured."
    );
  }

  if (transportOverride) {
    return typeof transportOverride === "function" ? transportOverride() : transportOverride;
  }

  const port = Number(env.SMTP_PORT || 587);
  const secure =
    env.SMTP_SECURE === "true" || (env.SMTP_SECURE !== "false" && port === 465);

  return nodemailer.createTransport({
    host: env.SMTP_HOST.trim(),
    port: Number.isFinite(port) && port > 0 ? port : 587,
    secure,
    auth: {
      user: env.SMTP_USER.trim(),
      pass: env.SMTP_PASS,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

function renderEmailShell({ heading, greeting, intro, buttonLabel, actionUrl, footerNote }) {
  const safeHeading = escapeHtml(heading);
  const safeGreeting = escapeHtml(greeting);
  const safeIntro = escapeHtml(intro);
  const safeButtonLabel = escapeHtml(buttonLabel);
  const safeUrl = escapeHtml(actionUrl);
  const safeFooter = escapeHtml(footerNote);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f6f3ec;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111113;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e0d5;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:24px 28px;border-bottom:1px solid #eeebe2;background:#111113;color:#f6f3ec;">
        <div style="font-size:16px;font-weight:700;letter-spacing:-0.01em;">CareerAI</div>
        <div style="font-size:12px;color:#c4c4cc;margin-top:2px;">AI-Powered Career Workspace</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111113;">${safeHeading}</h1>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#43434a;">${safeGreeting}</p>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#43434a;">${safeIntro}</p>
        <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px;">
          <tr>
            <td style="border-radius:10px;background:#e84118;">
              <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">${safeButtonLabel}</a>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#71717a;">Or copy and paste this link into your browser:</p>
        <p style="margin:0 0 18px;font-size:12px;line-height:1.5;word-break:break-all;color:#43434a;background:#f6f3ec;padding:10px 12px;border-radius:8px;">${safeUrl}</p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">${safeFooter}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendMailSafely(mailOptions, { env = process.env, transport } = {}) {
  const activeTransport = transport || createSmtpTransport(env);
  const from = (env.EMAIL_FROM || "CareerAI <no-reply@example.com>").trim();

  try {
    const info = await activeTransport.sendMail({
      from,
      ...mailOptions,
    });
    return {
      sent: true,
      messageId: info?.messageId || null,
    };
  } catch (error) {
    if (error instanceof EmailNotConfiguredError) {
      throw error;
    }
    const errName = error?.name || "Error";
    const errCode = error?.code ? ` code=${error.code}` : "";
    console.error(`Email delivery failure: ${errName}${errCode}`);
    throw new EmailDeliveryError();
  }
}

async function sendVerificationEmail({ to, name, rawToken, env = process.env, transport } = {}) {
  const baseUrl = resolveClientUrl(env);
  const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const greetingName = name ? `Hi ${name},` : "Hi there,";

  return sendMailSafely(
    {
      to,
      subject: "Verify your CareerAI email address",
      text: `${greetingName}\n\nPlease verify your CareerAI email address by opening the link below (valid for 24 hours):\n${verifyUrl}\n\nIf you did not create a CareerAI account, you can safely ignore this email.`,
      html: renderEmailShell({
        heading: "Verify your email address",
        greeting: greetingName,
        intro: "Please confirm this email address belongs to you to activate your CareerAI account. This verification link expires in 24 hours and can only be used once.",
        buttonLabel: "Verify Email Address",
        actionUrl: verifyUrl,
        footerNote: "If you did not create a CareerAI account, you can ignore this message safely.",
      }),
    },
    { env, transport }
  );
}

async function sendAccountClaimEmail({ to, name, rawToken, env = process.env, transport } = {}) {
  const baseUrl = resolveClientUrl(env);
  const claimUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}&intent=claim`;
  const greetingName = name ? `Hi ${name},` : "Hi there,";

  return sendMailSafely(
    {
      to,
      subject: "Complete your CareerAI account setup",
      text: `${greetingName}\n\nA registration attempt was made for your email while an unverified pending registration already existed. To protect your account, choose a fresh password and verify your email using the single-use link below (valid for 30 minutes):\n${claimUrl}\n\nIf you did not request this, you can safely ignore this message.`,
      html: renderEmailShell({
        heading: "Set a fresh password to claim your account",
        greeting: greetingName,
        intro: "An unverified registration already exists for this email address. To ensure only you control the credentials on this account, please set a fresh password using the single-use link below (valid for 30 minutes).",
        buttonLabel: "Verify & Set Password",
        actionUrl: claimUrl,
        footerNote: "Previous unverified signup links have been invalidated. If you did not request this, you can safely ignore this email.",
      }),
    },
    { env, transport }
  );
}

async function sendPasswordResetEmail({
  to,
  name,
  rawToken,
  isInitialSetup = false,
  env = process.env,
  transport,
} = {}) {
  const baseUrl = resolveClientUrl(env);
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const greetingName = name ? `Hi ${name},` : "Hi there,";

  const heading = isInitialSetup ? "Set a CareerAI password" : "Reset your CareerAI password";
  const subject = isInitialSetup ? "Set your CareerAI password" : "Reset your CareerAI password";
  const intro = isInitialSetup
    ? "We received a request to set a local password for your CareerAI account. Click below to choose your password. This link expires in 30 minutes and can only be used once."
    : "We received a request to reset your CareerAI password. Click below to choose a new password. This link expires in 30 minutes and can only be used once.";

  return sendMailSafely(
    {
      to,
      subject,
      text: `${greetingName}\n\n${intro}\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
      html: renderEmailShell({
        heading,
        greeting: greetingName,
        intro,
        buttonLabel: isInitialSetup ? "Set Password" : "Reset Password",
        actionUrl: resetUrl,
        footerNote: "Completing this step signs out older sessions. If you did not request this, you can ignore this message safely.",
      }),
    },
    { env, transport }
  );
}

module.exports = {
  EmailNotConfiguredError,
  EmailDeliveryError,
  isEmailConfigured,
  createSmtpTransport,
  sendVerificationEmail,
  sendAccountClaimEmail,
  sendPasswordResetEmail,
  setEmailTransportOverride,
  resetEmailTransportOverride,
  resolveClientUrl,
};
