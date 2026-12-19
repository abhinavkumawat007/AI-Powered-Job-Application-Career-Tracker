const { OAuth2Client } = require("google-auth-library");

const ALLOWED_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const MAX_CREDENTIAL_LENGTH = 8192;

class GoogleAuthConfigError extends Error {
  constructor(message = "Google Sign-In is not configured on the server.") {
    super(message);
    this.name = "GoogleAuthConfigError";
    this.code = "GOOGLE_AUTH_NOT_CONFIGURED";
    this.statusCode = 503;
  }
}

class GoogleTokenInvalidError extends Error {
  constructor(message = "Google authentication failed.") {
    super(message);
    this.name = "GoogleTokenInvalidError";
    this.code = "GOOGLE_TOKEN_INVALID";
    this.statusCode = 401;
  }
}

let cachedClientId = null;
let cachedClient = null;
let verifierOverride = null;

function setGoogleVerifierOverride(fn) {
  verifierOverride = typeof fn === "function" ? fn : null;
}

function resetGoogleVerifierOverride() {
  verifierOverride = null;
}

function getOAuthClient(clientId) {
  if (!cachedClient || cachedClientId !== clientId) {
    cachedClient = new OAuth2Client(clientId);
    cachedClientId = clientId;
  }
  return cachedClient;
}

/**
 * Verifies a Google Identity Services ID token server-side and validates issuer,
 * audience, expiration, verified email flag, and stable `sub` subject identifier.
 */
async function verifyGoogleIdToken(
  credential,
  { clientId = process.env.GOOGLE_CLIENT_ID, oauthClient } = {}
) {
  if (typeof credential !== "string" || !credential.trim() || credential.length > MAX_CREDENTIAL_LENGTH) {
    throw new GoogleTokenInvalidError("A valid Google credential token is required.");
  }

  let payload;
  if (verifierOverride) {
    payload = await verifierOverride(credential.trim(), clientId);
  } else {
    const cleanClientId = typeof clientId === "string" ? clientId.trim() : "";
    if (!cleanClientId) {
      throw new GoogleAuthConfigError();
    }

    const client = oauthClient || getOAuthClient(cleanClientId);
    try {
      const ticket = await client.verifyIdToken({
        idToken: credential.trim(),
        audience: cleanClientId,
      });
      payload = ticket?.getPayload();
    } catch {
      throw new GoogleTokenInvalidError("Google credential could not be verified.");
    }

    // Re-check audience explicitly even when verifyIdToken succeeds
    const aud = payload?.aud;
    const audMatches = Array.isArray(aud)
      ? aud.includes(cleanClientId)
      : aud === cleanClientId;
    if (!audMatches) {
      throw new GoogleTokenInvalidError("Google credential audience mismatch.");
    }
  }

  if (!payload || typeof payload !== "object") {
    throw new GoogleTokenInvalidError("Google credential payload missing.");
  }

  if (!ALLOWED_ISSUERS.has(payload.iss)) {
    throw new GoogleTokenInvalidError("Google credential issuer invalid.");
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
    throw new GoogleTokenInvalidError("Google credential has expired.");
  }

  if (typeof payload.sub !== "string" || !payload.sub.trim()) {
    throw new GoogleTokenInvalidError("Google subject identifier missing.");
  }

  if (typeof payload.email !== "string" || !payload.email.trim()) {
    throw new GoogleTokenInvalidError("Google account email missing.");
  }

  if (payload.email_verified !== true) {
    throw new GoogleTokenInvalidError("Google account email must be verified.");
  }

  return {
    sub: payload.sub.trim(),
    email: payload.email.trim().toLowerCase(),
    name:
      typeof payload.name === "string" && payload.name.trim()
        ? payload.name.trim()
        : payload.email.trim().split("@")[0],
    iat: typeof payload.iat === "number" ? payload.iat : null,
    exp: payload.exp,
    emailVerified: true,
  };
}

module.exports = {
  GoogleAuthConfigError,
  GoogleTokenInvalidError,
  verifyGoogleIdToken,
  setGoogleVerifierOverride,
  resetGoogleVerifierOverride,
};
