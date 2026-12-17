let geminiClient = null;
let cachedApiKey = null;

const getDefaultGeminiModel = () =>
  process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";

const getGeminiClient = async () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error("GEMINI_API_KEY is not configured");
    err.code = "MISSING_API_KEY";
    err.status = 401;
    throw err;
  }

  if (geminiClient && cachedApiKey === apiKey) {
    return geminiClient;
  }

  const { GoogleGenAI } = await import("@google/genai");
  geminiClient = new GoogleGenAI({ apiKey });
  cachedApiKey = apiKey;

  return geminiClient;
};

const createTimeoutSignal = (timeoutMs, externalSignal) => {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Gemini request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal.reason || new Error("Request aborted"));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const cleanup = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  };

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup,
  };
};

const generateWithGemini = async (
  prompt,
  {
    systemInstruction,
    responseSchema,
    expectJson = true,
    timeoutMs = 8000,
    signal,
    model = getDefaultGeminiModel(),
  } = {}
) => {
  const ai = await getGeminiClient();
  const { signal: combinedSignal, didTimeout, cleanup } = createTimeoutSignal(
    timeoutMs,
    signal
  );

  const config = {
    abortSignal: combinedSignal,
    httpOptions: {
      timeout: timeoutMs,
      retryOptions: {
        attempts: 1,
      },
    },
  };

  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }

  if (expectJson) {
    config.responseMimeType = "application/json";
    if (responseSchema) {
      config.responseSchema = responseSchema;
    }
  }

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config,
    });

    if (!response?.text || !String(response.text).trim()) {
      throw new Error("Gemini returned an empty response");
    }

    return String(response.text);
  } catch (error) {
    if (didTimeout() || error?.name === "AbortError") {
      const timeoutErr = new Error(
        `Gemini request timed out after ${timeoutMs}ms`
      );
      timeoutErr.code = "ETIMEDOUT";
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw error;
  } finally {
    cleanup();
  }
};

module.exports = {
  generateWithGemini,
  getDefaultGeminiModel,
};
