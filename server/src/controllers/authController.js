const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const emailService = require("../services/emailService");
const googleAuthService = require("../services/googleAuthService");

const BCRYPT_MAX_BYTES = 72;
const MIN_PASSWORD_LENGTH = 6;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_RESEND_COOLDOWN_MS = 60 * 1000;
const RECENT_GOOGLE_REAUTH_SECONDS = 300;
const MAX_TOKEN_INPUT_LENGTH = 512;

const GENERIC_REGISTER_MESSAGE =
  "If your registration is eligible, we have sent verification or account instructions to your email.";
const GENERIC_RESEND_MESSAGE =
  "If an unverified account exists for that email, verification instructions have been sent.";
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  "If an account exists for that email, password recovery instructions have been sent.";

const isPlainObject = (val) => {
  if (val === null || typeof val !== "object" || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
};

const safeAuthLog = (label, error) => {
  const errType = error?.name || "Error";
  const errCode = error?.code ? ` code=${error.code}` : "";
  console.error(`${label}: ${errType}${errCode}`);
};

const hashOpaqueToken = (rawToken) => {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
};

const createOpaqueTokenPair = () => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  return {
    rawToken,
    tokenHash: hashOpaqueToken(rawToken),
  };
};

const resolveVerificationStatus = (user) => {
  if (user?.emailVerified === true) return "verified";
  if (user?.emailVerified === false) return "pending";
  return "unknown";
};

const formatUserResponse = (user) => {
  const verificationStatus = resolveVerificationStatus(user);
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    profile: user.profile || {
      headline: "",
      location: "",
      skills: [],
      github: "",
      linkedin: "",
    },
    verificationStatus,
    emailVerified: verificationStatus === "verified",
    hasLocalPassword: user.hasLocalPassword !== false,
    googleLinked: Boolean(user.googleSub),
  };
};

const generateToken = (userOrId, maybeVersion) => {
  const userId =
    userOrId && typeof userOrId === "object" && userOrId._id ? userOrId._id : userOrId;
  const versionFromObj =
    userOrId && typeof userOrId === "object" && Number.isInteger(userOrId.tokenVersion)
      ? userOrId.tokenVersion
      : 0;
  const tokenVersion = Number.isInteger(maybeVersion) ? maybeVersion : versionFromObj;

  return jwt.sign(
    { userId, tokenVersion },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d",
    }
  );
};

const validatePasswordCandidate = (password, fieldLabel = "Password") => {
  if (typeof password !== "string" || !password) {
    return `${fieldLabel} is required`;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `${fieldLabel} must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (Buffer.byteLength(password, "utf8") > BCRYPT_MAX_BYTES) {
    return `${fieldLabel} must not exceed ${BCRYPT_MAX_BYTES} bytes`;
  }
  return null;
};

const isWithinCooldown = (lastSentAt, nowMs = Date.now()) => {
  if (!lastSentAt) return false;
  const sentMs = new Date(lastSentAt).getTime();
  return Number.isFinite(sentMs) && nowMs - sentMs < EMAIL_RESEND_COOLDOWN_MS;
};

async function handlePendingAccountClaim({ existingUser, cleanEmail }) {
  const now = new Date();
  if (isWithinCooldown(existingUser.emailVerificationLastSentAt, now.getTime())) {
    return;
  }

  const { rawToken, tokenHash } = createOpaqueTokenPair();
  const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

  const claimed = await User.findOneAndUpdate(
    {
      _id: existingUser._id,
      emailVerified: false,
    },
    {
      $set: {
        emailVerificationTokenHash: null,
        emailVerificationExpiresAt: null,
        emailVerificationClaimRequired: true,
        emailVerificationLastSentAt: now,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: expiresAt,
      },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: "after" }
  );

  if (claimed) {
    await emailService.sendAccountClaimEmail({
      to: cleanEmail,
      name: claimed.name,
      rawToken,
    });
  }
}

// ======================================================
// REGISTER
// ======================================================
const register = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { name, email, password } = req.body;

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid name, email and password strings.",
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || !cleanEmail || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide name, email and password",
      });
    }

    if (!BASIC_EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    // Do NOT trim or silently modify passwords; enforce min length and bcrypt's 72-byte ceiling
    const passwordErr = validatePasswordCandidate(password, "Password");
    if (passwordErr) {
      return res.status(400).json({
        success: false,
        message: passwordErr,
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Email verification is currently unavailable because transactional email delivery is not configured.",
      });
    }

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      if (existingUser.emailVerified === false) {
        // Protect against pre-account hijacking: never replace stored password or let
        // a later plain verify click activate an attacker-chosen password.
        await handlePendingAccountClaim({ existingUser, cleanEmail });
      }
      return res.status(202).json({
        success: true,
        requiresVerification: true,
        message: GENERIC_REGISTER_MESSAGE,
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const { rawToken, tokenHash } = createOpaqueTokenPair();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS);

    let createdUser;
    try {
      createdUser = await User.create({
        name: cleanName,
        email: cleanEmail,
        password: hashedPassword,
        hasLocalPassword: true,
        emailVerified: false,
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: expiresAt,
        emailVerificationLastSentAt: now,
        emailVerificationClaimRequired: false,
        tokenVersion: 0,
      });
    } catch (createErr) {
      if (createErr?.code === 11000) {
        const racedExisting = await User.findOne({ email: cleanEmail });
        if (racedExisting && racedExisting.emailVerified === false) {
          await handlePendingAccountClaim({ existingUser: racedExisting, cleanEmail });
        }
        return res.status(202).json({
          success: true,
          requiresVerification: true,
          message: GENERIC_REGISTER_MESSAGE,
        });
      }
      throw createErr;
    }

    try {
      await emailService.sendVerificationEmail({
        to: cleanEmail,
        name: cleanName,
        rawToken,
      });
    } catch (mailErr) {
      // Recover cleanly: remove the brand-new unsent unverified account so a transient
      // SMTP outage does not strand the user in a permanent claim-required state.
      if (createdUser?._id && typeof User.deleteOne === "function") {
        try {
          await User.deleteOne({ _id: createdUser._id, emailVerified: false });
        } catch {
          // Ignore cleanup errors
        }
      }
      return res.status(mailErr?.statusCode || 503).json({
        success: false,
        code: mailErr?.code || "EMAIL_DELIVERY_FAILED",
        message:
          mailErr?.message ||
          "Unable to send verification email right now. Please try again shortly.",
      });
    }

    return res.status(202).json({
      success: true,
      requiresVerification: true,
      message: GENERIC_REGISTER_MESSAGE,
    });
  } catch (error) {
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Invalid registration data.",
      });
    }
    if (error?.statusCode === 503) {
      return res.status(503).json({
        success: false,
        code: error.code || "EMAIL_DELIVERY_FAILED",
        message: error.message,
      });
    }
    safeAuthLog("Register error", error);

    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// VERIFY EMAIL (SINGLE-USE ATOMIC POST CONFIRMATION)
// ======================================================
const verifyEmail = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { token, password, newPassword } = req.body;
    if (
      typeof token !== "string" ||
      !token.trim() ||
      token.length > MAX_TOKEN_INPUT_LENGTH
    ) {
      return res.status(400).json({
        success: false,
        code: "VERIFICATION_TOKEN_INVALID",
        message: "Verification link is invalid or has expired.",
      });
    }

    const hasNewPassword = typeof newPassword === "string" && newPassword.length > 0;
    const hasConfirmPassword = typeof password === "string" && password.length > 0;

    if (!hasNewPassword && !hasConfirmPassword) {
      return res.status(400).json({
        success: false,
        code: "CREDENTIAL_CONFIRMATION_REQUIRED",
        message:
          "Please confirm your registration password or set a fresh password to verify your account.",
      });
    }

    if (hasNewPassword) {
      const pwdErr = validatePasswordCandidate(newPassword, "New password");
      if (pwdErr) {
        return res.status(400).json({
          success: false,
          message: pwdErr,
        });
      }
    }

    const tokenHash = hashOpaqueToken(token.trim());
    const now = new Date();

    const candidate = await User.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: now },
      emailVerificationClaimRequired: { $ne: true },
    });

    if (!candidate) {
      return res.status(400).json({
        success: false,
        code: "VERIFICATION_TOKEN_INVALID",
        message:
          "Verification link is invalid, expired, or has already been used. Request a new link to continue.",
      });
    }

    let verifiedUser;
    if (hasNewPassword) {
      const hashedPassword = await bcrypt.hash(newPassword, 12);
      verifiedUser = await User.findOneAndUpdate(
        {
          _id: candidate._id,
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: { $gt: now },
          emailVerificationClaimRequired: { $ne: true },
        },
        {
          $set: {
            password: hashedPassword,
            hasLocalPassword: true,
            emailVerified: true,
            emailVerifiedAt: now,
            emailVerificationTokenHash: null,
            emailVerificationExpiresAt: null,
            emailVerificationClaimRequired: false,
          },
          $inc: { tokenVersion: 1 },
        },
        { returnDocument: "after" }
      );
    } else {
      if (
        candidate.hasLocalPassword === false ||
        typeof candidate.password !== "string" ||
        !candidate.password
      ) {
        return res.status(400).json({
          success: false,
          code: "CREDENTIAL_SETUP_REQUIRED",
          message: "Please set a fresh password to finish verifying this account.",
        });
      }

      const passwordMatch = await bcrypt.compare(password, candidate.password);
      if (!passwordMatch) {
        return res.status(401).json({
          success: false,
          code: "PASSWORD_MISMATCH",
          message:
            "That password does not match the pending registration. If you did not choose that password, switch to 'Set a fresh password' to claim your account securely.",
        });
      }

      verifiedUser = await User.findOneAndUpdate(
        {
          _id: candidate._id,
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: { $gt: now },
          emailVerificationClaimRequired: { $ne: true },
          password: candidate.password,
        },
        {
          $set: {
            emailVerified: true,
            emailVerifiedAt: now,
            emailVerificationTokenHash: null,
            emailVerificationExpiresAt: null,
            emailVerificationClaimRequired: false,
          },
        },
        { returnDocument: "after" }
      );
    }

    if (!verifiedUser) {
      return res.status(400).json({
        success: false,
        code: "VERIFICATION_TOKEN_INVALID",
        message:
          "Verification link is invalid, expired, or has already been used. Request a new link to continue.",
      });
    }

    return res.json({
      success: true,
      message: "Email verified successfully. You can now sign in.",
    });
  } catch (error) {
    safeAuthLog("Verify email error", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// RESEND VERIFICATION EMAIL (ANTI-ENUMERATION)
// ======================================================
const resendVerification = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { email } = req.body;
    if (typeof email !== "string" || !BASIC_EMAIL_REGEX.test(email.trim().toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Verification emails cannot be sent because SMTP delivery is not configured.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });

    if (user && user.emailVerified !== true) {
      const now = new Date();
      if (!isWithinCooldown(user.emailVerificationLastSentAt, now.getTime())) {
        const cooldownCutoff = new Date(now.getTime() - EMAIL_RESEND_COOLDOWN_MS);

        if (user.emailVerificationClaimRequired === true) {
          const { rawToken, tokenHash } = createOpaqueTokenPair();
          const claimExpiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

          const updated = await User.findOneAndUpdate(
            {
              _id: user._id,
              emailVerified: { $ne: true },
              $or: [
                { emailVerificationLastSentAt: null },
                { emailVerificationLastSentAt: { $lte: cooldownCutoff } },
              ],
            },
            {
              $set: {
                emailVerificationTokenHash: null,
                emailVerificationExpiresAt: null,
                emailVerificationLastSentAt: now,
                passwordResetTokenHash: tokenHash,
                passwordResetExpiresAt: claimExpiresAt,
              },
            },
            { returnDocument: "after" }
          );

          if (updated) {
            await emailService.sendAccountClaimEmail({
              to: cleanEmail,
              name: updated.name,
              rawToken,
            });
          }
        } else {
          const { rawToken, tokenHash } = createOpaqueTokenPair();
          const verifyExpiresAt = new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS);

          const updated = await User.findOneAndUpdate(
            {
              _id: user._id,
              emailVerified: { $ne: true },
              $or: [
                { emailVerificationLastSentAt: null },
                { emailVerificationLastSentAt: { $lte: cooldownCutoff } },
              ],
            },
            {
              $set: {
                emailVerificationTokenHash: tokenHash,
                emailVerificationExpiresAt: verifyExpiresAt,
                emailVerificationLastSentAt: now,
              },
            },
            { returnDocument: "after" }
          );

          if (updated) {
            await emailService.sendVerificationEmail({
              to: cleanEmail,
              name: updated.name,
              rawToken,
            });
          }
        }
      }
    }

    return res.json({
      success: true,
      message: GENERIC_RESEND_MESSAGE,
    });
  } catch (error) {
    if (error?.statusCode === 503) {
      return res.status(503).json({
        success: false,
        code: error.code || "EMAIL_DELIVERY_FAILED",
        message: error.message,
      });
    }
    safeAuthLog("Resend verification error", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// SEND VERIFICATION FOR AUTHENTICATED LEGACY/UNKNOWN ACCOUNT
// ======================================================
const sendAuthenticatedVerification = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.emailVerified === true) {
      return res.json({
        success: true,
        alreadyVerified: true,
        message: "Your email address is already verified.",
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Verification emails cannot be sent because SMTP delivery is not configured.",
      });
    }

    const now = new Date();
    if (isWithinCooldown(user.emailVerificationLastSentAt, now.getTime())) {
      return res.status(429).json({
        success: false,
        code: "COOLDOWN_ACTIVE",
        message: "Please wait a minute before requesting another verification email.",
      });
    }

    const { rawToken, tokenHash } = createOpaqueTokenPair();
    const expiresAt = new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS);

    const updated = await User.findOneAndUpdate(
      {
        _id: user._id,
        emailVerified: { $ne: true },
      },
      {
        $set: {
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: expiresAt,
          emailVerificationLastSentAt: now,
          emailVerificationClaimRequired: false,
        },
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      return res.json({
        success: true,
        alreadyVerified: true,
        message: "Your email address is already verified.",
      });
    }

    await emailService.sendVerificationEmail({
      to: updated.email,
      name: updated.name,
      rawToken,
    });

    return res.json({
      success: true,
      message: "Verification email sent. Check your inbox to confirm your email address.",
    });
  } catch (error) {
    if (error?.statusCode === 503) {
      return res.status(503).json({
        success: false,
        code: error.code || "EMAIL_DELIVERY_FAILED",
        message: error.message,
      });
    }
    safeAuthLog("Send authenticated verification error", error);
    return res.status(500).json({
      success: false,
      message: "Failed to send verification email",
    });
  }
};

// ======================================================
// LOGIN
// ======================================================
const login = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        success: false,
        message: "Please provide valid email and password strings.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and password",
      });
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user || user.hasLocalPassword === false || typeof user.password !== "string" || !user.password) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Do NOT trim password so exact characters/spaces match existing stored hashes
    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Newly registered unverified accounts must verify before workspace access.
    // Legacy accounts where emailVerified is missing remain eligible without marking them verified.
    if (user.emailVerified === false) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address before signing in.",
      });
    }

    const token = generateToken(user);

    return res.json({
      success: true,
      message: "Login successful",
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    safeAuthLog("Login error", error);

    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// GOOGLE SIGN-IN (OIDC ID TOKEN VERIFICATION)
// ======================================================
const googleAuth = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { credential } = req.body;
    const googleProfile = await googleAuthService.verifyGoogleIdToken(credential);

    // 1. Primary identity lookup strictly by stable Google sub.
    let user = await User.findOne({ googleSub: googleProfile.sub });
    if (user) {
      if (user.emailVerified === false) {
        return res.status(403).json({
          success: false,
          code: "EMAIL_NOT_VERIFIED",
          message: "Please verify your email address before signing in.",
        });
      }

      const token = generateToken(user);
      return res.json({
        success: true,
        message: "Login successful",
        token,
        user: formatUserResponse(user),
      });
    }

    // 2. Email collision check: never auto-link or authenticate an existing local/unlinked
    // account merely because Google returned the same email address.
    const existingByEmail = await User.findOne({ email: googleProfile.email });
    if (existingByEmail) {
      return res.status(409).json({
        success: false,
        code: "GOOGLE_ACCOUNT_LINK_REQUIRED",
        message:
          "Cannot complete Google sign-in for this account. Please sign in with your existing method.",
      });
    }

    // 3. Create new Google-only account (no fake password).
    try {
      user = await User.create({
        name: googleProfile.name,
        email: googleProfile.email,
        hasLocalPassword: false,
        googleSub: googleProfile.sub,
        emailVerified: true,
        emailVerifiedAt: new Date(),
        tokenVersion: 0,
      });
    } catch (createErr) {
      if (createErr?.code === 11000) {
        const racedBySub = await User.findOne({ googleSub: googleProfile.sub });
        if (racedBySub) {
          const token = generateToken(racedBySub);
          return res.json({
            success: true,
            message: "Login successful",
            token,
            user: formatUserResponse(racedBySub),
          });
        }
        return res.status(409).json({
          success: false,
          code: "GOOGLE_ACCOUNT_LINK_REQUIRED",
          message:
            "Cannot complete Google sign-in for this account. Please sign in with your existing method.",
        });
      }
      throw createErr;
    }

    const token = generateToken(user);
    return res.json({
      success: true,
      message: "Signed in with Google successfully",
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    if (error?.statusCode === 401 || error?.statusCode === 503) {
      return res.status(error.statusCode).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }
    safeAuthLog("Google auth error", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// LINK GOOGLE ACCOUNT (PROTECTED + FRESH PROOF)
// ======================================================
const linkGoogle = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { credential, currentPassword } = req.body;
    const googleProfile = await googleAuthService.verifyGoogleIdToken(credential);

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.hasLocalPassword !== false) {
      if (typeof currentPassword !== "string" || !currentPassword) {
        return res.status(400).json({
          success: false,
          message: "Current password is required to link your Google account.",
        });
      }
      const match = await bcrypt.compare(currentPassword, user.password);
      if (!match) {
        return res.status(401).json({
          success: false,
          message: "Current password is incorrect.",
        });
      }
    }

    if (user.googleSub === googleProfile.sub) {
      return res.json({
        success: true,
        message: "Google account is already linked.",
        user: formatUserResponse(user),
      });
    }

    if (user.googleSub && user.googleSub !== googleProfile.sub) {
      return res.status(409).json({
        success: false,
        code: "GOOGLE_ALREADY_LINKED",
        message: "A Google account is already linked to this profile.",
      });
    }

    const existingOwner = await User.findOne({ googleSub: googleProfile.sub });
    if (existingOwner && String(existingOwner._id) !== String(user._id)) {
      return res.status(409).json({
        success: false,
        code: "GOOGLE_LINK_CONFLICT",
        message: "Unable to link this Google account.",
      });
    }

    let updated;
    try {
      updated = await User.findOneAndUpdate(
        {
          _id: user._id,
          $or: [{ googleSub: null }, { googleSub: { $exists: false } }],
        },
        { $set: { googleSub: googleProfile.sub } },
        { returnDocument: "after" }
      );
    } catch (updateErr) {
      if (updateErr?.code === 11000) {
        return res.status(409).json({
          success: false,
          code: "GOOGLE_LINK_CONFLICT",
          message: "Unable to link this Google account.",
        });
      }
      throw updateErr;
    }

    if (!updated) {
      return res.status(409).json({
        success: false,
        code: "GOOGLE_ALREADY_LINKED",
        message: "A Google account is already linked to this profile.",
      });
    }

    return res.json({
      success: true,
      message: "Google account linked successfully.",
      user: formatUserResponse(updated),
    });
  } catch (error) {
    if (error?.statusCode === 401 || error?.statusCode === 503) {
      return res.status(error.statusCode).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }
    safeAuthLog("Link Google error", error);
    return res.status(500).json({
      success: false,
      message: "Failed to link Google account",
    });
  }
};

// ======================================================
// FORGOT PASSWORD (ANTI-ENUMERATION)
// ======================================================
const forgotPassword = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { email } = req.body;
    if (typeof email !== "string" || !BASIC_EMAIL_REGEX.test(email.trim().toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Password recovery is unavailable because transactional email delivery is not configured.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });

    if (user) {
      const now = new Date();
      if (!isWithinCooldown(user.passwordResetLastSentAt, now.getTime())) {
        const cooldownCutoff = new Date(now.getTime() - EMAIL_RESEND_COOLDOWN_MS);
        const { rawToken, tokenHash } = createOpaqueTokenPair();
        const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

        const updated = await User.findOneAndUpdate(
          {
            _id: user._id,
            $or: [
              { passwordResetLastSentAt: null },
              { passwordResetLastSentAt: { $lte: cooldownCutoff } },
            ],
          },
          {
            $set: {
              passwordResetTokenHash: tokenHash,
              passwordResetExpiresAt: expiresAt,
              passwordResetLastSentAt: now,
            },
          },
          { returnDocument: "after" }
        );

        if (updated) {
          await emailService.sendPasswordResetEmail({
            to: updated.email,
            name: updated.name,
            rawToken,
            isInitialSetup: updated.hasLocalPassword === false,
          });
        }
      }
    }

    return res.json({
      success: true,
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    });
  } catch (error) {
    if (error?.statusCode === 503) {
      return res.status(503).json({
        success: false,
        code: error.code || "EMAIL_DELIVERY_FAILED",
        message: error.message,
      });
    }
    safeAuthLog("Forgot password error", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// RESET PASSWORD (ATOMIC SINGLE-USE + SESSION INVALIDATION)
// ======================================================
const resetPassword = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { token, newPassword } = req.body;
    if (
      typeof token !== "string" ||
      !token.trim() ||
      token.length > MAX_TOKEN_INPUT_LENGTH
    ) {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_INVALID",
        message: "Password reset link is invalid or has expired.",
      });
    }

    const passwordErr = validatePasswordCandidate(newPassword, "New password");
    if (passwordErr) {
      return res.status(400).json({
        success: false,
        message: passwordErr,
      });
    }

    const tokenHash = hashOpaqueToken(token.trim());
    const hashedPassword = await bcrypt.hash(newPassword, 12);
    const now = new Date();

    const updated = await User.findOneAndUpdate(
      {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: now },
      },
      {
        $set: {
          password: hashedPassword,
          hasLocalPassword: true,
          emailVerified: true,
          emailVerifiedAt: now,
          emailVerificationTokenHash: null,
          emailVerificationExpiresAt: null,
          emailVerificationClaimRequired: false,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_INVALID",
        message: "Password reset link is invalid, expired, or has already been used.",
      });
    }

    // Do not auto-sign in after password reset; existing JWTs are invalidated via tokenVersion.
    return res.json({
      success: true,
      message: "Password updated successfully. Please sign in with your new password.",
    });
  } catch (error) {
    safeAuthLog("Reset password error", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// ======================================================
// SET INITIAL PASSWORD FOR GOOGLE-ONLY USERS (REQUIRES FRESH REAUTH)
// ======================================================
const setInitialPassword = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { newPassword, googleCredential } = req.body;
    const passwordErr = validatePasswordCandidate(newPassword, "New password");
    if (passwordErr) {
      return res.status(400).json({
        success: false,
        message: passwordErr,
      });
    }

    if (typeof googleCredential !== "string" || !googleCredential.trim()) {
      return res.status(401).json({
        success: false,
        code: "REAUTH_REQUIRED",
        message:
          "Fresh Google reauthentication or an email password-setup link is required before setting an initial password.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.hasLocalPassword !== false) {
      return res.status(400).json({
        success: false,
        message: "This account already has a password. Use Change Password instead.",
      });
    }

    const googleProfile = await googleAuthService.verifyGoogleIdToken(googleCredential);
    if (!user.googleSub || googleProfile.sub !== user.googleSub) {
      return res.status(403).json({
        success: false,
        code: "GOOGLE_MISMATCH",
        message: "Google reauthentication did not match the linked account.",
      });
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (
      typeof googleProfile.iat !== "number" ||
      nowSeconds - googleProfile.iat > RECENT_GOOGLE_REAUTH_SECONDS
    ) {
      return res.status(401).json({
        success: false,
        code: "REAUTH_STALE",
        message: "Recent Google reauthentication is required. Please verify with Google again.",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    const updated = await User.findOneAndUpdate(
      { _id: user._id, hasLocalPassword: false },
      {
        $set: {
          password: hashedPassword,
          hasLocalPassword: true,
        },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: "Password could not be set because account authentication state changed.",
      });
    }

    const token = generateToken(updated);

    return res.json({
      success: true,
      message: "Local password set successfully. Older sessions have been signed out.",
      token,
      user: formatUserResponse(updated),
    });
  } catch (error) {
    if (error?.statusCode === 401 || error?.statusCode === 503) {
      return res.status(error.statusCode).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }
    safeAuthLog("Set initial password error", error);
    return res.status(500).json({
      success: false,
      message: "Failed to set initial password",
    });
  }
};

// ======================================================
// GET PROFILE
// ======================================================
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select(
      "-password -emailVerificationTokenHash -passwordResetTokenHash"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.json({
      success: true,
      user: formatUserResponse(user),
    });
  } catch (error) {
    safeAuthLog("Get profile error", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load profile",
    });
  }
};

// ======================================================
// UPDATE PROFILE
// ======================================================
const updateProfile = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { name, headline, location, skills, github, linkedin } = req.body;

    for (const [key, val] of Object.entries({ name, headline, location, github, linkedin })) {
      if (val !== undefined && typeof val !== "string") {
        return res.status(400).json({
          success: false,
          message: `Profile field '${key}' must be a string.`,
        });
      }
    }

    if (
      skills !== undefined &&
      typeof skills !== "string" &&
      !(Array.isArray(skills) && skills.every((s) => typeof s === "string"))
    ) {
      return res.status(400).json({
        success: false,
        message: "Profile field 'skills' must be a string or array of strings.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (name !== undefined) {
      const cleanName = name.trim();
      if (!cleanName) {
        return res.status(400).json({
          success: false,
          message: "Name cannot be empty.",
        });
      }
      user.name = cleanName;
    }

    if (headline !== undefined) user.profile.headline = headline.trim();
    if (location !== undefined) user.profile.location = location.trim();
    if (github !== undefined) user.profile.github = github.trim();
    if (linkedin !== undefined) user.profile.linkedin = linkedin.trim();

    if (skills !== undefined) {
      user.profile.skills = Array.isArray(skills)
        ? skills.map((skill) => skill.trim()).filter(Boolean)
        : skills
            .split(",")
            .map((skill) => skill.trim())
            .filter(Boolean);
    }

    await user.save();

    return res.json({
      success: true,
      message: "Profile updated successfully",
      user: formatUserResponse(user),
    });
  } catch (error) {
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Invalid profile values.",
      });
    }
    safeAuthLog("Update profile error", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update profile",
    });
  }
};

// ======================================================
// CHANGE PASSWORD
// ======================================================
const changePassword = async (req, res) => {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object.",
      });
    }

    const { currentPassword, newPassword } = req.body;

    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({
        success: false,
        message: "Current password and new password must be strings",
      });
    }

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required",
      });
    }

    const passwordErr = validatePasswordCandidate(newPassword, "New password");
    if (passwordErr) {
      return res.status(400).json({
        success: false,
        message: passwordErr,
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.hasLocalPassword === false || typeof user.password !== "string" || !user.password) {
      return res.status(400).json({
        success: false,
        code: "NO_LOCAL_PASSWORD",
        message: "This account uses Google Sign-In and does not have a local password yet.",
      });
    }

    const passwordMatch = await bcrypt.compare(currentPassword, user.password);
    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: "Current password is incorrect",
      });
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0) + 1;
    await user.save();

    const token = generateToken(user);

    return res.json({
      success: true,
      message: "Password changed successfully. Older sessions have been signed out.",
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    safeAuthLog("Change password error", error);

    return res.status(500).json({
      success: false,
      message: "Failed to change password",
    });
  }
};

module.exports = {
  BCRYPT_MAX_BYTES,
  MIN_PASSWORD_LENGTH,
  EMAIL_RESEND_COOLDOWN_MS,
  RECENT_GOOGLE_REAUTH_SECONDS,
  GENERIC_REGISTER_MESSAGE,
  GENERIC_RESEND_MESSAGE,
  GENERIC_FORGOT_PASSWORD_MESSAGE,
  resolveVerificationStatus,
  formatUserResponse,
  generateToken,
  hashOpaqueToken,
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
};
