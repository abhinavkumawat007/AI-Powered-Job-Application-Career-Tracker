const express = require("express");
const protect = require("../middlewares/authMiddleware");
const { createAuthRateLimiters } = require("../middlewares/authRateLimiter");

const {
  register,
  verifyEmail,
  resendVerification,
  sendAuthenticatedVerification,
  login,
  googleAuth,
  linkGoogle,
  forgotPassword,
  resetPassword,
  setInitialPassword,
  getProfile,
  updateProfile,
  changePassword,
} = require("../controllers/authController");

function createAuthRouter({ rateLimitWindowMs, skipRateLimit = false } = {}) {
  const router = express.Router();
  const limiters = createAuthRateLimiters({
    windowMs: rateLimitWindowMs,
    skip: skipRateLimit ? () => true : undefined,
  });

  // Never cache authentication responses containing tokens, session states, or account metadata.
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("Pragma", "no-cache");
    next();
  });

  // Public authentication endpoints
  router.post("/register", limiters.registerIp, limiters.registerAccount, register);
  router.post("/login", limiters.loginIp, limiters.loginAccount, login);
  router.post("/google", limiters.googleIp, googleAuth);
  router.post("/verify-email", limiters.verifyEmailIp, verifyEmail);
  router.post(
    "/resend-verification",
    limiters.resendVerificationIp,
    limiters.resendVerificationAccount,
    resendVerification
  );
  router.post(
    "/forgot-password",
    limiters.forgotPasswordIp,
    limiters.forgotPasswordAccount,
    forgotPassword
  );
  router.post("/reset-password", limiters.resetPasswordIp, resetPassword);

  // Authenticated account endpoints
  router.get("/profile", protect, getProfile);
  router.put("/profile", protect, updateProfile);
  router.post("/send-verification", protect, limiters.sendVerificationUser, sendAuthenticatedVerification);
  router.post("/link-google", protect, limiters.linkGoogleUser, linkGoogle);
  router.post("/set-password", protect, limiters.setPasswordUser, setInitialPassword);
  router.put("/change-password", protect, limiters.changePasswordUser, changePassword);

  return router;
}

const defaultRouter = createAuthRouter();
defaultRouter.createAuthRouter = createAuthRouter;

module.exports = defaultRouter;
