const { generateWithGemini } = require("./geminiService");
const { generateWithGroq } = require("./groqService");
const { createFallbackAnalysis } = require("./fallbackService");

class AIUnavailableError extends Error {
  constructor(
    message = "All configured AI providers are currently unavailable. Please try again shortly.",
    attempts = []
  ) {
    super(message);
    this.name = "AIUnavailableError";
    this.statusCode = 503;
    this.attempts = attempts;
  }
}

const getDefaultProviderTimeoutMs = () =>
  Number(process.env.AI_PROVIDER_TIMEOUT_MS) || 8000;

const getDefaultTotalDeadlineMs = () =>
  Number(process.env.AI_TOTAL_DEADLINE_MS) || 15000;

const DEFAULT_COOLDOWN_FAILURE_THRESHOLD = 3;
const getDefaultCooldownMs = () =>
  Number(process.env.AI_COOLDOWN_MS) || 30000;

const parseProviderPriority = (
  priorityEnv = process.env.AI_PROVIDER_PRIORITY
) => {
  // Default to groq,gemini based on measured live latencies (~0.8-3.5s vs ~1.6-2.9s)
  // while remaining fully configurable via AI_PROVIDER_PRIORITY.
  const raw = String(priorityEnv || "groq,gemini")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p === "gemini" || p === "groq");

  return raw.length > 0 ? [...new Set(raw)] : ["groq", "gemini"];
};

// Lightweight in-memory provider health tracker for optional cooldowns
const providerHealth = {
  gemini: { consecutiveFailures: 0, cooldownUntil: 0 },
  groq: { consecutiveFailures: 0, cooldownUntil: 0 },
};

const resetProviderHealth = () => {
  for (const key of Object.keys(providerHealth)) {
    providerHealth[key].consecutiveFailures = 0;
    providerHealth[key].cooldownUntil = 0;
  }
};

const recordProviderSuccess = (providerKey) => {
  if (!providerHealth[providerKey]) return;
  providerHealth[providerKey].consecutiveFailures = 0;
  providerHealth[providerKey].cooldownUntil = 0;
};

const recordProviderFailure = (providerKey, errorType, cooldownMs) => {
  if (!providerHealth[providerKey]) return;
  // Do not put provider on cooldown for caller validation errors or single transient issues
  if (errorType === "validation_error" || errorType === "aborted") return;

  const entry = providerHealth[providerKey];
  entry.consecutiveFailures += 1;

  if (
    cooldownMs > 0 &&
    entry.consecutiveFailures >= DEFAULT_COOLDOWN_FAILURE_THRESHOLD
  ) {
    entry.cooldownUntil = Date.now() + cooldownMs;
  }
};

const isProviderCoolingDown = (providerKey, now = Date.now()) => {
  const entry = providerHealth[providerKey];
  if (!entry) return false;
  return entry.cooldownUntil > now;
};

const getErrorStatus = (error) => {
  const numeric = Number(
    error?.status ??
      error?.statusCode ??
      error?.response?.status ??
      error?.error?.code
  );
  return Number.isFinite(numeric) ? numeric : null;
};

const sanitizeErrorInfo = (error) => {
  const status = getErrorStatus(error);
  const code = error?.code || error?.name || "UNKNOWN_ERROR";
  const msg = String(error?.message || "").toLowerCase();
  let errorType = "provider_error";

  if (
    code === "MISSING_API_KEY" ||
    status === 401 ||
    status === 403 ||
    msg.includes("api key") ||
    msg.includes("unauthorized")
  ) {
    errorType = "auth_error";
  } else if (
    status === 404 ||
    msg.includes("not found") ||
    msg.includes("does not exist") ||
    msg.includes("no longer available")
  ) {
    errorType = "invalid_model";
  } else if (
    status === 429 ||
    msg.includes("quota") ||
    msg.includes("rate limit")
  ) {
    errorType = "rate_limit";
  } else if (
    code === "ETIMEDOUT" ||
    status === 504 ||
    msg.includes("timed out") ||
    msg.includes("deadline")
  ) {
    errorType = "timeout";
  } else if (error?.name === "AbortError" || code === "ERR_CANCELED") {
    errorType = "aborted";
  } else if (status === 503 || status === 502) {
    errorType = "service_unavailable";
  } else if (error?.name === "SyntaxError") {
    errorType = "malformed_json";
  } else if (error?.isValidationError) {
    errorType = "validation_error";
  }

  return {
    httpStatus: status || undefined,
    code: String(code),
    errorType,
  };
};

const stripCodeFences = (text) => {
  return String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
};

const parseJsonFromResponse = (rawText) => {
  const cleaned = stripCodeFences(rawText);

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new SyntaxError("Response did not contain valid JSON");
  }
};

const coerceString = (item) => {
  if (item === null || item === undefined) return "";
  if (typeof item === "string") return item.trim();
  if (typeof item === "number" || typeof item === "boolean") {
    return String(item);
  }
  if (typeof item === "object") {
    const preferred =
      item.text ??
      item.description ??
      item.suggestion ??
      item.recommendation ??
      item.title ??
      item.name ??
      item.skill ??
      item.keyword ??
      item.value;

    if (typeof preferred === "string" && preferred.trim()) {
      const detail =
        item.detail || item.reason || item.explanation || item.description;
      if (
        typeof detail === "string" &&
        detail.trim() &&
        detail.trim() !== preferred.trim()
      ) {
        return `${preferred.trim()}: ${detail.trim()}`;
      }
      return preferred.trim();
    }

    const parts = Object.values(item)
      .filter((v) => typeof v === "string" || typeof v === "number")
      .map((v) => String(v).trim())
      .filter(Boolean);

    return parts.join(" — ");
  }
  return "";
};

const normalizeStringArray = (value, maxItems = 10) => {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];

  for (const entry of value) {
    const str = coerceString(entry);
    if (!str) continue;
    const key = str.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(str);
    if (result.length >= maxItems) break;
  }

  return result;
};

const runProvider = async ({
  providerName,
  prompt,
  systemInstruction,
  responseSchema,
  expectJson,
  timeoutMs,
  signal,
  providers,
}) => {
  if (providerName === "gemini") {
    const fn = providers?.gemini || generateWithGemini;
    return fn(prompt, {
      systemInstruction,
      responseSchema,
      expectJson,
      timeoutMs,
      signal,
    });
  }

  if (providerName === "groq") {
    const fn = providers?.groq || generateWithGroq;
    return fn(prompt, {
      systemInstruction,
      expectJson,
      timeoutMs,
      signal,
    });
  }

  throw new Error(`Unsupported AI provider: ${providerName}`);
};

const DISPLAY_NAME = {
  gemini: "Gemini",
  groq: "Groq",
};

/**
 * Executes a single provider call raced strictly against timeoutMs / externalSignal
 * so a late-resolving provider SDK promise can never linger or overwrite results.
 */
const invokeProviderWithBudget = ({
  providerName,
  prompt,
  systemInstruction,
  responseSchema,
  expectJson,
  budgetMs,
  externalSignal,
  providers,
}) => {
  return new Promise((resolve, reject) => {
    let settled = false;
    const providerController = new AbortController();

    const finishResolve = (val) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const timer = setTimeout(() => {
      const timeoutErr = new Error(
        `${DISPLAY_NAME[providerName]} timed out after ${budgetMs}ms`
      );
      timeoutErr.code = "ETIMEDOUT";
      timeoutErr.status = 504;
      providerController.abort(timeoutErr);
      finishReject(timeoutErr);
    }, budgetMs);

    const onExternalAbort = () => {
      const abortErr =
        externalSignal.reason instanceof Error
          ? externalSignal.reason
          : new Error("Request aborted");
      abortErr.name = "AbortError";
      providerController.abort(abortErr);
      finishReject(abortErr);
    };

    if (externalSignal) {
      if (externalSignal.aborted) {
        onExternalAbort();
        return;
      }
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }

    function cleanup() {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    }

    Promise.resolve()
      .then(() =>
        runProvider({
          providerName,
          prompt,
          systemInstruction,
          responseSchema,
          expectJson,
          timeoutMs: budgetMs,
          signal: providerController.signal,
          providers,
        })
      )
      .then(finishResolve, finishReject);
  });
};

const executeProviderChain = async ({
  task = "ai-task",
  prompt,
  systemInstruction,
  responseSchema,
  expectJson = true,
  validate,
  perProviderTimeoutMs = getDefaultProviderTimeoutMs(),
  totalDeadlineMs = getDefaultTotalDeadlineMs(),
  providerPriority,
  providers,
  signal,
  enableCooldown = !providers, // Enable cooldown in production; skip by default when providers are mocked unless explicitly enabled
  cooldownMs = getDefaultCooldownMs(),
}) => {
  const startedAt = Date.now();
  const deadlineAt = startedAt + totalDeadlineMs;
  const baseOrder = parseProviderPriority(providerPriority);

  // Order non-cooling providers first; if all are cooling down, still try baseOrder
  const activeProviders = enableCooldown
    ? baseOrder.filter((p) => !isProviderCoolingDown(p))
    : baseOrder;
  const order = activeProviders.length > 0 ? activeProviders : baseOrder;

  const attempts = [];

  if (enableCooldown && activeProviders.length > 0 && activeProviders.length < baseOrder.length) {
    for (const skippedKey of baseOrder) {
      if (!activeProviders.includes(skippedKey)) {
        attempts.push({
          provider: DISPLAY_NAME[skippedKey],
          status: "skipped",
          durationMs: 0,
          errorType: "cooldown_active",
        });
      }
    }
  }

  for (const providerKey of order) {
    if (signal?.aborted) {
      attempts.push({
        provider: DISPLAY_NAME[providerKey],
        status: "skipped",
        durationMs: 0,
        errorType: "aborted",
      });
      break;
    }

    const remainingMs = deadlineAt - Date.now();
    if (remainingMs <= 50) {
      attempts.push({
        provider: DISPLAY_NAME[providerKey],
        status: "skipped",
        durationMs: 0,
        errorType: "deadline_exceeded",
      });
      break;
    }

    const budgetMs = Math.min(perProviderTimeoutMs, remainingMs);
    const attemptStart = Date.now();

    try {
      const rawText = await invokeProviderWithBudget({
        providerName: providerKey,
        prompt,
        systemInstruction,
        responseSchema,
        expectJson,
        budgetMs,
        externalSignal: signal,
        providers,
      });

      let parsed = rawText;
      if (expectJson) {
        parsed = parseJsonFromResponse(rawText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new SyntaxError("Parsed JSON must be an object");
        }
        if (validate) {
          try {
            parsed = validate(parsed);
          } catch (valErr) {
            valErr.isValidationError = true;
            throw valErr;
          }
        }
      } else {
        const textOut = String(rawText || "").trim();
        if (!textOut) {
          throw new Error("Empty text response from AI provider");
        }
        parsed = textOut;
      }

      const durationMs = Date.now() - attemptStart;
      if (enableCooldown) {
        recordProviderSuccess(providerKey);
      }

      attempts.push({
        provider: DISPLAY_NAME[providerKey],
        status: "succeeded",
        durationMs,
      });

      console.info(
        `[AI:${task}] ${DISPLAY_NAME[providerKey]} succeeded in ${durationMs}ms`
      );

      return {
        provider: DISPLAY_NAME[providerKey],
        isFallback: false,
        data: parsed,
        timings: {
          aiTotalMs: Date.now() - startedAt,
          attempts,
        },
      };
    } catch (error) {
      const durationMs = Date.now() - attemptStart;
      const sanitized = sanitizeErrorInfo(error);

      if (enableCooldown) {
        recordProviderFailure(providerKey, sanitized.errorType, cooldownMs);
      }

      attempts.push({
        provider: DISPLAY_NAME[providerKey],
        status: "failed",
        durationMs,
        ...sanitized,
      });

      console.warn(
        `[AI:${task}] ${DISPLAY_NAME[providerKey]} failed in ${durationMs}ms (${sanitized.errorType}${sanitized.httpStatus ? ` HTTP ${sanitized.httpStatus}` : ""})`
      );
    }
  }

  throw new AIUnavailableError(
    "All configured AI providers are currently unavailable.",
    attempts
  );
};

const generateStructuredJSON = async ({
  task = "structured-json",
  prompt,
  systemInstruction,
  responseSchema,
  validate,
  fallback,
  perProviderTimeoutMs = getDefaultProviderTimeoutMs(),
  totalDeadlineMs = getDefaultTotalDeadlineMs(),
  providerPriority,
  providers,
  signal,
  enableCooldown,
  cooldownMs,
}) => {
  const startedAt = Date.now();

  try {
    const result = await executeProviderChain({
      task,
      prompt,
      systemInstruction,
      responseSchema,
      expectJson: true,
      validate,
      perProviderTimeoutMs,
      totalDeadlineMs,
      providerPriority,
      providers,
      signal,
      enableCooldown,
      cooldownMs,
    });

    return {
      provider: result.provider,
      isFallback: false,
      data: result.data,
      timings: result.timings,
    };
  } catch (error) {
    if (typeof fallback === "function") {
      const fallbackStart = Date.now();
      const fallbackData = fallback();
      const fallbackDurationMs = Date.now() - fallbackStart;

      console.info(
        `[AI:${task}] Using deterministic fallback in ${fallbackDurationMs}ms`
      );

      return {
        provider: "Rule-based",
        isFallback: true,
        data: fallbackData,
        timings: {
          aiTotalMs: Date.now() - startedAt,
          fallbackMs: fallbackDurationMs,
          attempts: error.attempts || [],
        },
      };
    }

    throw error;
  }
};

const generateText = async ({
  task = "text-generation",
  prompt,
  systemInstruction,
  perProviderTimeoutMs = getDefaultProviderTimeoutMs(),
  totalDeadlineMs = getDefaultTotalDeadlineMs(),
  providerPriority,
  providers,
  signal,
  enableCooldown,
  cooldownMs,
}) => {
  const result = await executeProviderChain({
    task,
    prompt,
    systemInstruction,
    expectJson: false,
    perProviderTimeoutMs,
    totalDeadlineMs,
    providerPriority,
    providers,
    signal,
    enableCooldown,
    cooldownMs,
  });

  return {
    provider: result.provider,
    text: result.data,
    timings: result.timings,
  };
};

// Backwards-compatible wrapper for legacy callers
const generateAIAnalysis = async ({
  prompt,
  missingTechnicalSkills,
  missingSoftSkills,
  missingPreferredSkills,
}) => {
  const res = await generateStructuredJSON({
    task: "legacy-analysis",
    prompt,
    fallback: () =>
      createFallbackAnalysis({
        missingTechnicalSkills,
        missingSoftSkills,
        missingPreferredSkills,
      }),
  });

  return {
    provider: res.provider,
    isFallback: res.isFallback,
    timings: res.timings,
    ...res.data,
  };
};

module.exports = {
  AIUnavailableError,
  generateStructuredJSON,
  generateText,
  generateAIAnalysis,
  parseJsonFromResponse,
  coerceString,
  normalizeStringArray,
  parseProviderPriority,
  sanitizeErrorInfo,
  resetProviderHealth,
  isProviderCoolingDown,
};
