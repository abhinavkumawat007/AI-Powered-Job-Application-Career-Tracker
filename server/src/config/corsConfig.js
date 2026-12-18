const DEV_DEFAULT_ORIGINS = Object.freeze([
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
]);

const ALLOWED_CORS_METHODS = Object.freeze([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
]);

const ALLOWED_CORS_HEADERS = Object.freeze([
  "Content-Type",
  "Authorization",
  "x-timezone",
  "Idempotency-Key",
]);

/**
 * Parses a single origin token strictly.
 * Accepts ONLY scheme://host[:port] HTTP/HTTPS origins with zero credentials,
 * paths, query strings, fragments, wildcards, or malformed syntax.
 */
const parseStrictHttpOrigin = (rawEntry) => {
  if (typeof rawEntry !== "string") {
    return { valid: false, reason: "Origin entry must be a string." };
  }
  const trimmed = rawEntry.trim();
  if (!trimmed) {
    return { valid: false, reason: "Empty origin entry." };
  }
  if (trimmed === "*" || trimmed.includes("*")) {
    return { valid: false, reason: "Wildcard origins are disallowed when credentials are enabled." };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Malformed URL syntax." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, reason: "Only HTTP and HTTPS origins are permitted." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: "Embedded credentials in origin URLs are prohibited." };
  }
  if (parsed.search || parsed.hash) {
    return { valid: false, reason: "Query strings and fragments are not valid in origins." };
  }
  if (parsed.pathname !== "/") {
    return { valid: false, reason: "Origin URLs must not include paths." };
  }
  // Never silently rewrite or normalize mismatched origin forms (including trailing slashes)
  if (trimmed !== parsed.origin) {
    return { valid: false, reason: "Configured entry is not a clean scheme://host[:port] origin." };
  }

  return { valid: true, origin: parsed.origin };
};

/**
 * Resolves explicit CORS origin configuration from environment variables.
 * - Production: fail-closed when CORS_ALLOWED_ORIGINS is missing, empty, or invalid.
 * - Development: falls back narrowly to localhost/127.0.0.1 on Vite ports 5173/5174 when unset.
 */
const resolveCorsConfig = (env = process.env) => {
  const nodeEnv = String(env?.NODE_ENV || "development").trim().toLowerCase();
  const isProduction = nodeEnv === "production";
  const rawConfigured = env?.CORS_ALLOWED_ORIGINS;
  const hasExplicitEnv =
    typeof rawConfigured === "string" && rawConfigured.trim().length > 0;

  if (!hasExplicitEnv) {
    if (isProduction) {
      return {
        isProduction: true,
        configured: false,
        allowedOrigins: [],
        rejectedEntries: [],
        diagnostic:
          "CORS_ALLOWED_ORIGINS is missing or empty in production; cross-origin browser requests are blocked (fail-closed).",
      };
    }

    return {
      isProduction: false,
      configured: false,
      allowedOrigins: [...DEV_DEFAULT_ORIGINS],
      rejectedEntries: [],
      diagnostic: null,
    };
  }

  const parts = rawConfigured
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  const allowedOrigins = [];
  const rejectedEntries = [];
  const seen = new Set();

  for (const part of parts) {
    const check = parseStrictHttpOrigin(part);
    if (!check.valid) {
      rejectedEntries.push({ entry: part, reason: check.reason });
      continue;
    }
    if (!seen.has(check.origin)) {
      seen.add(check.origin);
      allowedOrigins.push(check.origin);
    }
  }

  if (isProduction && (allowedOrigins.length === 0 || rejectedEntries.length > 0)) {
    const diagnostic =
      allowedOrigins.length === 0
        ? "CORS_ALLOWED_ORIGINS contains no valid HTTP/HTTPS origins in production; cross-origin browser requests are blocked (fail-closed)."
        : `CORS_ALLOWED_ORIGINS contains invalid entry/entries in production (${rejectedEntries.map((r) => r.reason).join(" ")}).`;

    return {
      isProduction: true,
      configured: false,
      allowedOrigins: [],
      rejectedEntries,
      diagnostic,
    };
  }

  return {
    isProduction,
    configured: true,
    allowedOrigins,
    rejectedEntries,
    diagnostic:
      rejectedEntries.length > 0
        ? `Ignored invalid CORS_ALLOWED_ORIGINS entry/entries (${rejectedEntries.length}).`
        : null,
  };
};

/**
 * Builds express/cors middleware options with strict origin checking, credentials enabled,
 * preflight handling, and custom header support (e.g. Authorization, x-timezone).
 */
const createCorsOptions = (env = process.env) => {
  const config = resolveCorsConfig(env);
  const allowSet = new Set(config.allowedOrigins);

  return {
    config,
    corsOptions: {
      origin(requestOrigin, callback) {
        // Non-browser / same-origin / server-to-server calls without an Origin header pass through
        if (!requestOrigin) {
          return callback(null, true);
        }

        const parsed = parseStrictHttpOrigin(requestOrigin);
        if (parsed.valid && allowSet.has(parsed.origin)) {
          return callback(null, true);
        }

        // Deny without reflecting untrusted origin or triggering a 500 error
        return callback(null, false);
      },
      credentials: true,
      methods: [...ALLOWED_CORS_METHODS],
      allowedHeaders: [...ALLOWED_CORS_HEADERS],
      optionsSuccessStatus: 204,
    },
  };
};

module.exports = {
  DEV_DEFAULT_ORIGINS,
  ALLOWED_CORS_METHODS,
  ALLOWED_CORS_HEADERS,
  parseStrictHttpOrigin,
  resolveCorsConfig,
  createCorsOptions,
};
