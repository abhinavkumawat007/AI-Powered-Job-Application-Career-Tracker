const crypto = require("crypto");

const ALLOWED_TRISTATE = new Set(["present", "not_detected", "unknown"]);
const ALLOWED_EXTRACT_STATUS = new Set(["extracted", "partial", "unavailable"]);
const FALLBACK_HMAC_SECRET = crypto.randomBytes(32).toString("hex");
const MAX_TOKEN_LENGTH = 4096;

const getFactsSigningSecret = () =>
  process.env.JWT_SECRET && String(process.env.JWT_SECRET).trim().length >= 8
    ? String(process.env.JWT_SECRET).trim()
    : FALLBACK_HMAC_SECRET;

const hashResumeForBinding = (resumeText) =>
  crypto
    .createHash("sha256")
    .update(String(resumeText || "").trim())
    .digest("hex")
    .slice(0, 24);

const clampInt = (val, max = 100) => {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.floor(n));
};

/**
 * Strictly validates and sanitizes a PII-free structuredFacts object.
 * Drops unknown keys, raw URLs, email addresses, and out-of-range numbers.
 */
const sanitizeStructuredFacts = (raw) => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const emailStatus = ALLOWED_TRISTATE.has(raw.emailStatus)
    ? raw.emailStatus
    : raw.hasEmail
      ? "present"
      : "not_detected";
  const phoneStatus = ALLOWED_TRISTATE.has(raw.phoneStatus)
    ? raw.phoneStatus
    : raw.hasPhone
      ? "present"
      : "not_detected";
  const linkExtractionStatus = ALLOWED_EXTRACT_STATUS.has(raw.linkExtractionStatus)
    ? raw.linkExtractionStatus
    : "unavailable";

  const hasLinkedInProfile = Boolean(raw.hasLinkedInProfile);
  const hasGitHubProfile = Boolean(raw.hasGitHubProfile);
  const githubRepositoryCount = clampInt(raw.githubRepositoryCount, 50);
  const otherRepositoryCount = clampInt(raw.otherRepositoryCount, 50);
  const projectRepositoryCount = clampInt(
    raw.projectRepositoryCount !== undefined
      ? raw.projectRepositoryCount
      : githubRepositoryCount + otherRepositoryCount,
    100
  );

  const linkedInProfileStatus = ALLOWED_TRISTATE.has(raw.linkedInProfileStatus)
    ? raw.linkedInProfileStatus
    : hasLinkedInProfile
      ? "present"
      : linkExtractionStatus === "unavailable"
        ? "unknown"
        : "not_detected";

  const gitHubProfileStatus = ALLOWED_TRISTATE.has(raw.gitHubProfileStatus)
    ? raw.gitHubProfileStatus
    : hasGitHubProfile
      ? "present"
      : linkExtractionStatus === "unavailable"
        ? "unknown"
        : "not_detected";

  const hasMetrics = Boolean(raw.hasMetrics);
  const metricCount = clampInt(raw.metricCount, 50);

  return {
    emailStatus,
    phoneStatus,
    linkedInProfileStatus,
    gitHubProfileStatus,
    hasLinkedInProfile,
    hasGitHubProfile,
    projectRepositoryCount,
    githubRepositoryCount,
    otherRepositoryCount,
    hasPortfolioLink: Boolean(raw.hasPortfolioLink),
    certificationLinkCount: clampInt(raw.certificationLinkCount, 50),
    emailLinkCount: clampInt(raw.emailLinkCount, 20),
    otherLinkCount: clampInt(raw.otherLinkCount, 50),
    plainTextLinkCount: clampInt(raw.plainTextLinkCount, 100),
    annotationOnlyLinkCount: clampInt(raw.annotationOnlyLinkCount, 100),
    totalUniqueLinks: clampInt(raw.totalUniqueLinks, 100),
    rejectedUnsafeSchemeCount: clampInt(raw.rejectedUnsafeSchemeCount, 50),
    linkExtractionStatus,
    hasMetrics,
    metricCount,
  };
};

/**
 * Signs server-extracted PII-free structuredFacts bound to authenticated userId
 * and a hash of the analyzed resume text so feedback retries cannot forge evidence.
 */
const signStructuredFactsToken = ({ facts, userId = "anon", resumeText = "", ttlMs = 2 * 60 * 60 * 1000 }) => {
  const cleanFacts = sanitizeStructuredFacts(facts);
  if (!cleanFacts) return null;

  const payload = {
    v: 1,
    uid: String(userId || "anon"),
    rh: hashResumeForBinding(resumeText),
    exp: Date.now() + ttlMs,
    facts: cleanFacts,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getFactsSigningSecret())
    .update(encoded)
    .digest("base64url");

  return `${encoded}.${sig}`;
};

/**
 * Verifies a signed structuredFactsToken strictly against userId, resumeText hash,
 * HMAC signature, expiration, and schema validation. Returns null on any failure.
 */
const verifyStructuredFactsToken = (token, { userId = "anon", resumeText = "" } = {}) => {
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getFactsSigningSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || parsed.v !== 1) return null;
    if (String(parsed.uid) !== String(userId || "anon")) return null;
    if (parsed.rh !== hashResumeForBinding(resumeText)) return null;
    if (!Number.isFinite(parsed.exp) || parsed.exp < Date.now()) return null;
    return sanitizeStructuredFacts(parsed.facts);
  } catch {
    return null;
  }
};

module.exports = {
  sanitizeStructuredFacts,
  signStructuredFactsToken,
  verifyStructuredFactsToken,
  hashResumeForBinding,
};
