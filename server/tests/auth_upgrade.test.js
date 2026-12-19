const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const User = require("../src/models/User");
const authController = require("../src/controllers/authController");
const protect = require("../src/middlewares/authMiddleware");
const emailService = require("../src/services/emailService");
const googleAuthService = require("../src/services/googleAuthService");
const { createApp } = require("../src/app");
const { createAuthRouter } = require("../src/routes/authRoutes");
const { migrateAuthUsers } = require("../scripts/migrateAuthUsers");

const TEST_JWT_SECRET = "auth_upgrade_test_secret_key_for_ci_123456";

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    set(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function extractTokenFromEmail(mail) {
  const match = String(mail?.text || "").match(/token=([a-f0-9]+)/i);
  return match ? match[1] : null;
}

function buildInMemoryUserHarness() {
  const users = new Map();
  const orig = {
    findOne: User.findOne,
    create: User.create,
    findById: User.findById,
    findOneAndUpdate: User.findOneAndUpdate,
    deleteOne: User.deleteOne,
  };

  const matchesClause = (u, clause) => {
    if (!clause || typeof clause !== "object") return true;
    for (const [key, val] of Object.entries(clause)) {
      if (key === "$or") {
        if (!val.some((sub) => matchesClause(u, sub))) return false;
        continue;
      }
      const actual = u[key];
      if (val && typeof val === "object" && !(val instanceof Date)) {
        if ("$gt" in val && !(actual && new Date(actual) > new Date(val.$gt))) return false;
        if ("$lte" in val && !(actual && new Date(actual) <= new Date(val.$lte))) return false;
        if ("$ne" in val && actual === val.$ne) return false;
        if ("$exists" in val && Boolean(actual !== undefined) !== Boolean(val.$exists)) {
          return false;
        }
      } else if (val === null) {
        if (actual !== null && actual !== undefined) return false;
      } else if (actual !== val) {
        return false;
      }
    }
    return true;
  };

  const wrapUser = (raw) => {
    raw.save = async () => raw;
    return raw;
  };

  User.findOne = async (query) => {
    for (const u of users.values()) {
      if (matchesClause(u, query)) return u;
    }
    return null;
  };

  User.create = async (doc) => {
    for (const existing of users.values()) {
      if (doc.email && existing.email === doc.email) {
        const err = new Error("E11000 duplicate key email");
        err.code = 11000;
        throw err;
      }
      if (doc.googleSub && existing.googleSub === doc.googleSub) {
        const err = new Error("E11000 duplicate key googleSub");
        err.code = 11000;
        throw err;
      }
    }
    const id = `507f1f77bcf86cd79943${String(users.size + 1000).slice(0, 4)}`;
    const u = wrapUser({
      _id: id,
      profile: { headline: "", location: "", skills: [], github: "", linkedin: "" },
      tokenVersion: 0,
      hasLocalPassword: doc.hasLocalPassword !== undefined ? doc.hasLocalPassword : true,
      ...doc,
    });
    users.set(id, u);
    return u;
  };

  User.findById = (id) => {
    const found = users.get(String(id)) || null;
    const result = {
      select: async () => found,
      then: (resolve, reject) => Promise.resolve(found).then(resolve, reject),
    };
    return result;
  };

  User.findOneAndUpdate = async (filter, update) => {
    for (const u of users.values()) {
      if (!matchesClause(u, filter)) continue;
      if (update?.$set) {
        if (update.$set.googleSub) {
          for (const other of users.values()) {
            if (other._id !== u._id && other.googleSub === update.$set.googleSub) {
              const err = new Error("E11000 duplicate key googleSub");
              err.code = 11000;
              throw err;
            }
          }
        }
        Object.assign(u, update.$set);
      }
      if (update?.$inc) {
        for (const [k, delta] of Object.entries(update.$inc)) {
          u[k] = (Number(u[k]) || 0) + delta;
        }
      }
      return u;
    }
    return null;
  };

  User.deleteOne = async (filter) => {
    for (const [k, u] of users.entries()) {
      if (matchesClause(u, filter)) {
        users.delete(k);
        return { deletedCount: 1 };
      }
    }
    return { deletedCount: 0 };
  };

  return {
    users,
    restore() {
      User.findOne = orig.findOne;
      User.create = orig.create;
      User.findById = orig.findById;
      User.findOneAndUpdate = orig.findOneAndUpdate;
      User.deleteOne = orig.deleteOne;
    },
  };
}

test("Pre-account hijacking, account claim, anti-enumeration, and atomic single-use email verification", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const harness = buildInMemoryUserHarness();
  const sentEmails = [];
  emailService.setEmailTransportOverride({
    sendMail: async (msg) => {
      sentEmails.push(msg);
      return { messageId: `msg-${sentEmails.length}` };
    },
  });

  try {
    // 1. Initial registration creates pending unverified account with no JWT issued
    const reg1 = createMockRes();
    await authController.register(
      { body: { name: "Victim", email: "victim@example.com", password: "AttackerPassword1!" } },
      reg1
    );
    assert.equal(reg1.statusCode, 202);
    assert.equal(reg1.body.token, undefined);
    assert.equal(sentEmails.length, 1);

    const originalToken = extractTokenFromEmail(sentEmails[0]);
    assert.ok(originalToken);

    const storedVictim = await User.findOne({ email: "victim@example.com" });
    assert.notEqual(storedVictim.emailVerificationTokenHash, originalToken);
    assert.equal(storedVictim.emailVerificationTokenHash, authController.hashOpaqueToken(originalToken));

    // Unverified login blocked with 403 EMAIL_NOT_VERIFIED
    const blockedLogin = createMockRes();
    await authController.login(
      { body: { email: "victim@example.com", password: "AttackerPassword1!" } },
      blockedLogin
    );
    assert.equal(blockedLogin.statusCode, 403);
    assert.equal(blockedLogin.body.code, "EMAIL_NOT_VERIFIED");

    // 2. Victim attempts registration before old link clicked (move cooldown past 60s)
    storedVictim.emailVerificationLastSentAt = new Date(Date.now() - 120_000);
    const reg2 = createMockRes();
    await authController.register(
      { body: { name: "Victim Real", email: "victim@example.com", password: "VictimPassword9!" } },
      reg2
    );
    assert.equal(reg2.statusCode, 202);
    assert.equal(reg2.body.message, reg1.body.message); // Enumeration-resistant identical response

    // Prior verification token MUST NOT activate attacker's password
    const staleVerify = createMockRes();
    await authController.verifyEmail(
      { body: { token: originalToken, newPassword: "AttemptBypassPass1!" } },
      staleVerify
    );
    assert.equal(staleVerify.statusCode, 400);

    // Resend after claim-conflict sends claim/reset link (also cannot activate old verification token)
    storedVictim.emailVerificationLastSentAt = new Date(Date.now() - 120_000);
    const resendRes = createMockRes();
    await authController.resendVerification({ body: { email: "victim@example.com" } }, resendRes);
    assert.equal(resendRes.statusCode, 200);
    assert.match(sentEmails[2].subject, /complete your careerai account setup/i);

    const claimToken = extractTokenFromEmail(sentEmails[2]);
    assert.ok(claimToken);

    // Atomic concurrent account claim via resetPassword: only 1 succeeds
    const claimA = createMockRes();
    const claimB = createMockRes();
    await Promise.all([
      authController.resetPassword({ body: { token: claimToken, newPassword: "VictimFinalPass#1" } }, claimA),
      authController.resetPassword({ body: { token: claimToken, newPassword: "WrongConcurrentPass#2" } }, claimB),
    ]);
    assert.equal(claimA.statusCode, 200);
    assert.equal(claimB.statusCode, 400);
    assert.equal(claimA.body.token, undefined); // Must not auto-sign in after reset

    // Attacker's old password fails; victim's chosen password works
    const attackerLogin = createMockRes();
    await authController.login(
      { body: { email: "victim@example.com", password: "AttackerPassword1!" } },
      attackerLogin
    );
    assert.equal(attackerLogin.statusCode, 401);

    const victimLogin = createMockRes();
    await authController.login(
      { body: { email: "victim@example.com", password: "VictimFinalPass#1" } },
      victimLogin
    );
    assert.equal(victimLogin.statusCode, 200);
    assert.equal(victimLogin.body.user.verificationStatus, "verified");

    // Non-existent resend / duplicate verified register keep enumeration resistance
    const unknownResend = createMockRes();
    await authController.resendVerification({ body: { email: "nobody-here@example.com" } }, unknownResend);
    assert.equal(unknownResend.statusCode, 200);
    assert.equal(unknownResend.body.message, resendRes.body.message);

    const dupVerifiedReg = createMockRes();
    await authController.register(
      { body: { name: "Probe", email: "victim@example.com", password: "ProbePassword1!" } },
      dupVerifiedReg
    );
    assert.equal(dupVerifiedReg.statusCode, 202);
    assert.equal(dupVerifiedReg.body.message, reg1.body.message);
  } finally {
    emailService.resetEmailTransportOverride();
    harness.restore();
  }
});

test("Single-use atomic verification, expired tokens, email delivery failure recovery & duplicate signup race", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const harness = buildInMemoryUserHarness();
  const sentEmails = [];

  try {
    // A. Email delivery failure removes newly created unsent user so registration can be retried cleanly
    emailService.setEmailTransportOverride({
      sendMail: async () => {
        throw new Error("SMTP timeout");
      },
    });

    const failedReg = createMockRes();
    await authController.register(
      { body: { name: "Retry User", email: "retry@example.com", password: "Password123!" } },
      failedReg
    );
    assert.equal(failedReg.statusCode, 503);
    assert.equal(await User.findOne({ email: "retry@example.com" }), null);

    // B. Recover cleanly when SMTP succeeds
    emailService.setEmailTransportOverride({
      sendMail: async (msg) => {
        sentEmails.push(msg);
        return { messageId: "ok-1" };
      },
    });

    const okReg = createMockRes();
    await authController.register(
      { body: { name: "Retry User", email: "retry@example.com", password: "Password123!" } },
      okReg
    );
    assert.equal(okReg.statusCode, 202);
    const verifyToken = extractTokenFromEmail(sentEmails[0]);

    // C. Token-only verify without password proof blocked & expired token rejected
    const tokenOnlyRes = createMockRes();
    await authController.verifyEmail({ body: { token: verifyToken } }, tokenOnlyRes);
    assert.equal(tokenOnlyRes.statusCode, 400);
    assert.equal(tokenOnlyRes.body.code, "CREDENTIAL_CONFIRMATION_REQUIRED");

    const userDoc = await User.findOne({ email: "retry@example.com" });
    userDoc.emailVerificationExpiresAt = new Date(Date.now() - 1000);
    const expiredRes = createMockRes();
    await authController.verifyEmail(
      { body: { token: verifyToken, password: "Password123!" } },
      expiredRes
    );
    assert.equal(expiredRes.statusCode, 400);

    // Restore validity and test concurrent double consumption with password confirmation
    userDoc.emailVerificationExpiresAt = new Date(Date.now() + 60_000);
    const v1 = createMockRes();
    const v2 = createMockRes();
    await Promise.all([
      authController.verifyEmail({ body: { token: verifyToken, password: "Password123!" } }, v1),
      authController.verifyEmail({ body: { token: verifyToken, password: "Password123!" } }, v2),
    ]);
    const vStatuses = [v1.statusCode, v2.statusCode].sort();
    assert.deepEqual(vStatuses, [200, 400]);

    // D. Duplicate concurrent User.create race (E11000) handled safely without 500
    const origFindOne = User.findOne;
    let firstCheck = true;
    User.findOne = async (q) => {
      if (firstCheck && q.email === "retry@example.com") {
        firstCheck = false;
        return null; // simulate TOCTOU race where two requests both pass findOne simultaneously
      }
      return origFindOne(q);
    };
    const raceRes = createMockRes();
    await authController.register(
      { body: { name: "Race", email: "retry@example.com", password: "OtherPassword123!" } },
      raceRes
    );
    User.findOne = origFindOne;
    assert.equal(raceRes.statusCode, 202);
  } finally {
    emailService.resetEmailTransportOverride();
    harness.restore();
  }
});

test("Legacy users preserve login without setting emailVerified=true and support explicit verification", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const harness = buildInMemoryUserHarness();
  const sentEmails = [];
  emailService.setEmailTransportOverride({
    sendMail: async (msg) => {
      sentEmails.push(msg);
      return { messageId: "legacy-verify-1" };
    },
  });

  try {
    const pwdHash = await bcrypt.hash("LegacySecret99!", 10);
    const legacyUser = await User.create({
      name: "Legacy Account",
      email: "legacy@example.com",
      password: pwdHash,
      // Explicitly omit emailVerified, hasLocalPassword, tokenVersion
      hasLocalPassword: undefined,
      emailVerified: undefined,
      tokenVersion: undefined,
    });
    delete legacyUser.emailVerified;
    delete legacyUser.hasLocalPassword;
    delete legacyUser.tokenVersion;

    const loginRes = createMockRes();
    await authController.login(
      { body: { email: "legacy@example.com", password: "LegacySecret99!" } },
      loginRes
    );
    assert.equal(loginRes.statusCode, 200);
    assert.equal(loginRes.body.user.verificationStatus, "unknown");
    assert.equal(loginRes.body.user.emailVerified, false);
    assert.equal(legacyUser.emailVerified, undefined);

    // Migration script sets structural defaults ONLY and never verifies email
    await migrateAuthUsers({
      UserModel: {
        updateMany: async (_filter, update) => {
          if (update.$set.tokenVersion !== undefined && legacyUser.tokenVersion === undefined) {
            legacyUser.tokenVersion = update.$set.tokenVersion;
            return { modifiedCount: 1 };
          }
          if (update.$set.hasLocalPassword === true && legacyUser.hasLocalPassword === undefined) {
            legacyUser.hasLocalPassword = true;
            return { modifiedCount: 1 };
          }
          return { modifiedCount: 0 };
        },
      },
    });
    assert.equal(legacyUser.tokenVersion, 0);
    assert.equal(legacyUser.hasLocalPassword, true);
    assert.equal(legacyUser.emailVerified, undefined);

    // Legacy user explicitly verifies via Settings authenticated verification endpoint
    const sendVerifyRes = createMockRes();
    await authController.sendAuthenticatedVerification(
      { user: { _id: legacyUser._id } },
      sendVerifyRes
    );
    assert.equal(sendVerifyRes.statusCode, 200);
    const token = extractTokenFromEmail(sentEmails[0]);
    const verifyRes = createMockRes();
    await authController.verifyEmail(
      { body: { token, password: "LegacySecret99!" } },
      verifyRes
    );
    assert.equal(verifyRes.statusCode, 200);
    assert.equal(legacyUser.emailVerified, true);
  } finally {
    emailService.resetEmailTransportOverride();
    harness.restore();
  }
});

test("Account-claim security: attacker pre-registration cannot activate attacker password even via first verification link", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const harness = buildInMemoryUserHarness();
  const sentEmails = [];
  emailService.setEmailTransportOverride({
    sendMail: async (msg) => {
      sentEmails.push(msg);
      return { messageId: `hijack-${sentEmails.length}` };
    },
  });

  try {
    // 1. Attacker registers victim's email and chooses AttackerPassword1!
    const regRes = createMockRes();
    await authController.register(
      { body: { name: "Attacker Setup", email: "target@example.com", password: "AttackerPassword1!" } },
      regRes
    );
    assert.equal(regRes.statusCode, 202);
    assert.equal(sentEmails.length, 1);

    // 2. Legitimate owner receives verification email #1
    const firstToken = extractTokenFromEmail(sentEmails[0]);
    assert.ok(firstToken);

    // 3. Attempting verify with token only MUST NOT verify or enable attacker's credential
    const naiveVerify = createMockRes();
    await authController.verifyEmail({ body: { token: firstToken } }, naiveVerify);
    assert.equal(naiveVerify.statusCode, 400);
    assert.equal(naiveVerify.body.code, "CREDENTIAL_CONFIRMATION_REQUIRED");

    // 3b. Owner enters what they expect or wrong password -> rejected without consuming token
    const mismatchVerify = createMockRes();
    await authController.verifyEmail(
      { body: { token: firstToken, password: "OwnerGuessedPassword!" } },
      mismatchVerify
    );
    assert.equal(mismatchVerify.statusCode, 401);
    assert.equal(mismatchVerify.body.code, "PASSWORD_MISMATCH");

    // Attacker still CANNOT sign in
    const attackerAttempt1 = createMockRes();
    await authController.login(
      { body: { email: "target@example.com", password: "AttackerPassword1!" } },
      attackerAttempt1
    );
    assert.equal(attackerAttempt1.statusCode, 403);

    // 4. Owner activates original verification link by establishing fresh credentials
    const claimVerify = createMockRes();
    await authController.verifyEmail(
      { body: { token: firstToken, newPassword: "OwnerEstablishedPass#9" } },
      claimVerify
    );
    assert.equal(claimVerify.statusCode, 200);

    // Replay of first link fails atomically
    const replay = createMockRes();
    await authController.verifyEmail(
      { body: { token: firstToken, newPassword: "AttackerReplayPass#1" } },
      replay
    );
    assert.equal(replay.statusCode, 400);

    // Attacker's pre-set password is NEVER usable
    const attackerAttempt2 = createMockRes();
    await authController.login(
      { body: { email: "target@example.com", password: "AttackerPassword1!" } },
      attackerAttempt2
    );
    assert.equal(attackerAttempt2.statusCode, 401);

    // Owner signs in with their freshly established credential
    const ownerLogin = createMockRes();
    await authController.login(
      { body: { email: "target@example.com", password: "OwnerEstablishedPass#9" } },
      ownerLogin
    );
    assert.equal(ownerLogin.statusCode, 200);
    assert.equal(ownerLogin.body.user.emailVerified, true);
  } finally {
    emailService.resetEmailTransportOverride();
    harness.restore();
  }
});

test("Google Sign-In security: sub identity, third-party email safety, linking & initial password reauth", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const harness = buildInMemoryUserHarness();
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const nowIat = Math.floor(Date.now() / 1000) - 10;

  try {
    // 1. Reject invalid issuer/email_verified
    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      sub: "sub-unverified",
      email: "unv@gmail.com",
      email_verified: false,
    }));
    const badVerify = createMockRes();
    await authController.googleAuth({ body: { credential: "tok-1" } }, badVerify);
    assert.equal(badVerify.statusCode, 401);

    // 2. Third-party email matching an existing local account MUST NOT auto-link or authenticate
    const localHash = await bcrypt.hash("LocalPass123!", 10);
    const localUser = await User.create({
      name: "Local Owner",
      email: "owner@company-domain.com",
      password: localHash,
      hasLocalPassword: true,
      emailVerified: true,
      tokenVersion: 0,
    });

    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      iat: nowIat,
      sub: "google-sub-hijack-attempt",
      email: "owner@company-domain.com",
      email_verified: true,
      name: "Third Party Google",
    }));
    const blockedAutoLink = createMockRes();
    await authController.googleAuth({ body: { credential: "tok-2" } }, blockedAutoLink);
    assert.equal(blockedAutoLink.statusCode, 409);
    assert.equal(localUser.googleSub, undefined);

    // 3. Google-only signup creates account without fake local password
    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      iat: nowIat,
      sub: "google-sub-primary",
      email: "guser@gmail.com",
      email_verified: true,
      name: "Google User",
    }));
    const gSignup = createMockRes();
    await authController.googleAuth({ body: { credential: "tok-3" } }, gSignup);
    assert.equal(gSignup.statusCode, 200);
    assert.equal(gSignup.body.user.hasLocalPassword, false);
    assert.equal(gSignup.body.user.googleLinked, true);

    // Preserves Google identity by sub even if verified Google email changes later
    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      iat: nowIat,
      sub: "google-sub-primary",
      email: "renamed-guser@gmail.com",
      email_verified: true,
      name: "Google User",
    }));
    const gReturn = createMockRes();
    await authController.googleAuth({ body: { credential: "tok-4" } }, gReturn);
    assert.equal(gReturn.statusCode, 200);
    assert.equal(String(gReturn.body.user.id), String(gSignup.body.user.id));

    // 4. Stolen/stale JWT alone MUST NOT set initial password on Google-only account
    const gUserId = gSignup.body.user.id;
    const noReauth = createMockRes();
    await authController.setInitialPassword(
      { user: { _id: gUserId }, body: { newPassword: "HijackedPassword1!" } },
      noReauth
    );
    assert.equal(noReauth.statusCode, 401);

    // Stale Google credential iat (> 300s old) rejected
    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      iat: Math.floor(Date.now() / 1000) - 600,
      sub: "google-sub-primary",
      email: "guser@gmail.com",
      email_verified: true,
    }));
    const staleReauth = createMockRes();
    await authController.setInitialPassword(
      {
        user: { _id: gUserId },
        body: { newPassword: "ValidPassword1!", googleCredential: "tok-stale" },
      },
      staleReauth
    );
    assert.equal(staleReauth.statusCode, 401);
    assert.equal(staleReauth.body.code, "REAUTH_STALE");

    // Recent valid Google reauth succeeds and bumps tokenVersion
    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      iat: Math.floor(Date.now() / 1000) - 5,
      sub: "google-sub-primary",
      email: "guser@gmail.com",
      email_verified: true,
    }));
    const validSet = createMockRes();
    await authController.setInitialPassword(
      {
        user: { _id: gUserId },
        body: { newPassword: "ValidPassword1!", googleCredential: "tok-fresh" },
      },
      validSet
    );
    assert.equal(validSet.statusCode, 200);
    assert.equal(validSet.body.user.hasLocalPassword, true);

    // 5. Protected POST /api/auth/link-google enforces password proof and blocks cross-account sub collision
    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      iat: nowIat,
      sub: "google-sub-primary", // already owned by gUserId!
      email: "guser@gmail.com",
      email_verified: true,
    }));
    const wrongPassLink = createMockRes();
    await authController.linkGoogle(
      {
        user: { _id: localUser._id },
        body: { credential: "tok-link-1", currentPassword: "WrongPassword!" },
      },
      wrongPassLink
    );
    assert.equal(wrongPassLink.statusCode, 401);

    const collisionLink = createMockRes();
    await authController.linkGoogle(
      {
        user: { _id: localUser._id },
        body: { credential: "tok-link-2", currentPassword: "LocalPass123!" },
      },
      collisionLink
    );
    assert.equal(collisionLink.statusCode, 409);

    googleAuthService.setGoogleVerifierOverride(async () => ({
      iss: "https://accounts.google.com",
      aud: "test-client",
      exp: futureExp,
      iat: nowIat,
      sub: "google-sub-distinct-for-local",
      email: "personal-gmail@gmail.com",
      email_verified: true,
    }));
    const successLink = createMockRes();
    await authController.linkGoogle(
      {
        user: { _id: localUser._id },
        body: { credential: "tok-link-3", currentPassword: "LocalPass123!" },
      },
      successLink
    );
    assert.equal(successLink.statusCode, 200);
    assert.equal(successLink.body.user.googleLinked, true);
  } finally {
    googleAuthService.resetGoogleVerifierOverride();
    harness.restore();
  }
});

test("Old JWT is immediately invalidated by protect middleware after password reset or change", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const harness = buildInMemoryUserHarness();
  const sentEmails = [];
  emailService.setEmailTransportOverride({
    sendMail: async (msg) => {
      sentEmails.push(msg);
      return { messageId: "reset-1" };
    },
  });

  try {
    const pwdHash = await bcrypt.hash("OldPassword123!", 10);
    const user = await User.create({
      name: "Session User",
      email: "session@example.com",
      password: pwdHash,
      hasLocalPassword: true,
      emailVerified: true,
      tokenVersion: 0,
    });

    const oldJwt = authController.generateToken(user);

    // Passes protect initially
    let nextCalled = false;
    await protect(
      { headers: { authorization: `Bearer ${oldJwt}` } },
      createMockRes(),
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, true);

    // Trigger Forgot Password + Reset Password
    const forgotRes = createMockRes();
    await authController.forgotPassword({ body: { email: "session@example.com" } }, forgotRes);
    assert.equal(forgotRes.statusCode, 200);
    const resetToken = extractTokenFromEmail(sentEmails[0]);
    const resetRes = createMockRes();
    await authController.resetPassword(
      { body: { token: resetToken, newPassword: "NewPassword456!" } },
      resetRes
    );
    assert.equal(resetRes.statusCode, 200);
    assert.equal(user.tokenVersion, 1);

    // Old JWT is rejected by protect middleware
    let staleNextCalled = false;
    const staleRes = createMockRes();
    await protect(
      { headers: { authorization: `Bearer ${oldJwt}` } },
      staleRes,
      () => {
        staleNextCalled = true;
      }
    );
    assert.equal(staleNextCalled, false);
    assert.equal(staleRes.statusCode, 401);
    assert.equal(staleRes.body.code, "SESSION_INVALIDATED");
  } finally {
    emailService.resetEmailTransportOverride();
    harness.restore();
  }
});

test("HTTP rate limiter protects auth endpoints and ignores spoofed X-Forwarded-For when trust proxy is off", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const harness = buildInMemoryUserHarness();
  const app = createApp({
    silentDiagnostics: true,
    env: { NODE_ENV: "test", CORS_ALLOWED_ORIGINS: "http://localhost:5173", TRUST_PROXY: "0" },
    authRouter: createAuthRouter({ rateLimitWindowMs: 60_000 }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    let lastStatus = 0;
    let sawNoStoreHeader = false;
    // Send 14 login attempts with changing X-Forwarded-For headers — trust proxy=0 ignores spoofing
    for (let i = 0; i < 14; i++) {
      const resp = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": `203.0.113.${i + 1}`,
        },
        body: JSON.stringify({ email: "ratelimit@example.com", password: "wrong" }),
      });
      lastStatus = resp.status;
      if (resp.headers.get("cache-control") === "no-store") {
        sawNoStoreHeader = true;
      }
      if (lastStatus === 429) break;
    }
    assert.equal(sawNoStoreHeader, true);
    assert.equal(lastStatus, 429);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    harness.restore();
  }
});

test("Logs never leak raw verification/reset tokens, passwords, or JWT secrets", async () => {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  const origConsoleError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.map(String).join(" "));

  const origFindOne = User.findOne;
  User.findOne = async () => {
    const err = new Error("DB error carrying SuperSecretPass123! and raw_tok_abc");
    err.name = "MongoServerError";
    throw err;
  };

  try {
    await authController.login(
      { body: { email: "private@example.com", password: "SuperSecretPass123!" } },
      createMockRes()
    );
    await authController.forgotPassword(
      { body: { email: "private@example.com" } },
      createMockRes()
    );
    const joined = logged.join("\n");
    assert.equal(joined.includes("SuperSecretPass123!"), false);
    assert.equal(joined.includes("raw_tok_abc"), false);
    assert.equal(joined.includes(TEST_JWT_SECRET), false);
  } finally {
    User.findOne = origFindOne;
    console.error = origConsoleError;
  }
});
