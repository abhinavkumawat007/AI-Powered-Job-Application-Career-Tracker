const Groq = require("groq-sdk");

let groqClient = null;
let cachedApiKey = null;

const getDefaultGroqModel = () =>
  process.env.GROQ_MODEL || "openai/gpt-oss-120b";

const getGroqClient = () => {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    const err = new Error("GROQ_API_KEY is not configured");
    err.code = "MISSING_API_KEY";
    err.status = 401;
    throw err;
  }

  if (groqClient && cachedApiKey === apiKey) {
    return groqClient;
  }

  groqClient = new Groq({
    apiKey,
    maxRetries: 0,
  });
  cachedApiKey = apiKey;

  return groqClient;
};

const createTimeoutSignal = (timeoutMs, externalSignal) => {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Groq request timed out after ${timeoutMs}ms`));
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

const generateWithGroq = async (
  prompt,
  {
    systemInstruction,
    expectJson = true,
    timeoutMs = 8000,
    signal,
    model = getDefaultGroqModel(),
  } = {}
) => {
  const groq = getGroqClient();
  const { signal: combinedSignal, didTimeout, cleanup } = createTimeoutSignal(
    timeoutMs,
    signal
  );

  const defaultSystem = expectJson
    ? "You are a precise career and resume assistant. Return only valid JSON with no markdown or commentary."
    : "You are a practical, honest career assistant. Base your advice strictly on the user's actual data.";

  try {
    const completion = await groq.chat.completions.create(
      {
        model,
        messages: [
          {
            role: "system",
            content: systemInstruction || defaultSystem,
          },
          {
            role: "user",
            content: prompt,
          },
        ],
        temperature: 0.2,
      },
      {
        signal: combinedSignal,
        timeout: timeoutMs,
        maxRetries: 0,
      }
    );

    const content = completion.choices?.[0]?.message?.content;

    if (!content || !String(content).trim()) {
      throw new Error("Groq returned an empty response");
    }

    return String(content);
  } catch (error) {
    if (didTimeout() || error?.name === "AbortError") {
      const timeoutErr = new Error(
        `Groq request timed out after ${timeoutMs}ms`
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
  generateWithGroq,
  getDefaultGroqModel,
};
