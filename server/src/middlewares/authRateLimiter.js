const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const DEFAULT_WINDOW_MS = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;

function extractClientIpKey(req) {
  return ipKeyGenerator(req.ip || req.socket?.remoteAddress || "unknown");
}

function extractNormalizedEmail(req) {
  const email = req.body?.email;
  if (typeof email !== "string") return "no-email";
  const cleaned = email.trim().toLowerCase().slice(0, 254);
  return cleaned || "no-email";
}

function rateLimitHandler(_req, res) {
  return res.status(429).json({
    success: false,
    code: "RATE_LIMIT_EXCEEDED",
    message: "Too many authentication requests. Please wait a few minutes and try again.",
  });
}

function buildLimiter({ windowMs = DEFAULT_WINDOW_MS, max, keyGenerator, skip }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator,
    skip,
    handler: rateLimitHandler,
    validate: {
      xForwardedForHeader: false,
    },
  });
}

function createAuthRateLimiters({ windowMs = DEFAULT_WINDOW_MS, skip } = {}) {
  const ipOnlyKey = (req) => extractClientIpKey(req);
  const ipAndEmailKey = (req) => `${extractClientIpKey(req)}:${extractNormalizedEmail(req)}`;
  const userOrIpKey = (req) =>
    req.user?._id ? `user:${String(req.user._id)}` : extractClientIpKey(req);

  return {
    loginIp: buildLimiter({ windowMs, max: 30, keyGenerator: ipOnlyKey, skip }),
    loginAccount: buildLimiter({ windowMs, max: 12, keyGenerator: ipAndEmailKey, skip }),
    registerIp: buildLimiter({ windowMs, max: 15, keyGenerator: ipOnlyKey, skip }),
    registerAccount: buildLimiter({ windowMs, max: 5, keyGenerator: ipAndEmailKey, skip }),
    googleIp: buildLimiter({ windowMs, max: 25, keyGenerator: ipOnlyKey, skip }),
    verifyEmailIp: buildLimiter({ windowMs, max: 20, keyGenerator: ipOnlyKey, skip }),
    resendVerificationIp: buildLimiter({ windowMs, max: 12, keyGenerator: ipOnlyKey, skip }),
    resendVerificationAccount: buildLimiter({ windowMs, max: 5, keyGenerator: ipAndEmailKey, skip }),
    forgotPasswordIp: buildLimiter({ windowMs, max: 12, keyGenerator: ipOnlyKey, skip }),
    forgotPasswordAccount: buildLimiter({ windowMs, max: 5, keyGenerator: ipAndEmailKey, skip }),
    resetPasswordIp: buildLimiter({ windowMs, max: 15, keyGenerator: ipOnlyKey, skip }),
    changePasswordUser: buildLimiter({ windowMs, max: 10, keyGenerator: userOrIpKey, skip }),
    setPasswordUser: buildLimiter({ windowMs, max: 10, keyGenerator: userOrIpKey, skip }),
    linkGoogleUser: buildLimiter({ windowMs, max: 10, keyGenerator: userOrIpKey, skip }),
    sendVerificationUser: buildLimiter({ windowMs, max: 6, keyGenerator: userOrIpKey, skip }),
  };
}

module.exports = {
  DEFAULT_WINDOW_MS,
  createAuthRateLimiters,
  extractClientIpKey,
  extractNormalizedEmail,
};
