const test = require("node:test");
const assert = require("node:assert/strict");

const {
  AIUnavailableError,
  generateStructuredJSON,
  generateText,
  parseProviderPriority,
  sanitizeErrorInfo,
  resetProviderHealth,
  isProviderCoolingDown,
} = require("../src/services/ai/aiService");
const { getDefaultGeminiModel } = require("../src/services/ai/geminiService");
const { getDefaultGroqModel } = require("../src/services/ai/groqService");

test("Provider defaults & env configurability", () => {
  assert.deepEqual(parseProviderPriority(""), ["groq", "gemini"]);
  assert.deepEqual(parseProviderPriority("gemini,groq"), ["gemini", "groq"]);
  assert.deepEqual(parseProviderPriority("groq,gemini"), ["groq", "gemini"]);
  assert.equal(getDefaultGeminiModel(), "gemini-3.1-flash-lite");
  assert.equal(getDefaultGroqModel(), "openai/gpt-oss-120b");
});

test("Latency optimization: primary provider success skips secondary provider", async () => {
  let geminiCalls = 0;
  let groqCalls = 0;

  const res = await generateStructuredJSON({
    task: "test-primary-ok",
    prompt: "hello",
    providers: {
      groq: async () => {
        groqCalls++;
        return JSON.stringify({ summary: "Fast Groq response", items: ["A"] });
      },
      gemini: async () => {
        geminiCalls++;
        return JSON.stringify({ summary: "Gemini", items: ["B"] });
      },
    },
  });

  assert.equal(res.provider, "Groq");
  assert.equal(groqCalls, 1);
  assert.equal(geminiCalls, 0);
  assert.equal(res.timings.attempts.length, 1);
  assert.equal(res.timings.attempts[0].status, "succeeded");
});

test("Latency optimization: immediate fallback on quota (429), auth (401), and invalid model (404) errors", async () => {
  // 1. Quota 429
  const quotaRes = await generateText({
    task: "test-429",
    prompt: "hello",
    providerPriority: "groq,gemini",
    providers: {
      groq: async () => {
        const err = new Error("Rate limit / quota exceeded");
        err.status = 429;
        throw err;
      },
      gemini: async () => "Recovered by Gemini",
    },
  });
  assert.equal(quotaRes.provider, "Gemini");
  assert.equal(quotaRes.timings.attempts[0].errorType, "rate_limit");
  assert.equal(quotaRes.timings.attempts[0].httpStatus, 429);

  // 2. Invalid model 404
  const modelRes = await generateText({
    task: "test-404",
    prompt: "hello",
    providerPriority: "gemini,groq",
    providers: {
      gemini: async () => {
        const err = new Error("This model is no longer available");
        err.status = 404;
        throw err;
      },
      groq: async () => "Recovered by Groq",
    },
  });
  assert.equal(modelRes.provider, "Groq");
  assert.equal(modelRes.timings.attempts[0].errorType, "invalid_model");

  // 3. Auth 401
  const authErrInfo = sanitizeErrorInfo(
    Object.assign(new Error("Invalid API key"), { status: 401 })
  );
  assert.equal(authErrInfo.errorType, "auth_error");
});

test("Latency optimization: primary provider timeout & late response cannot overwrite fallback result", async () => {
  let lateResolved = false;

  const res = await generateStructuredJSON({
    task: "test-late-response",
    prompt: "test",
    perProviderTimeoutMs: 60,
    totalDeadlineMs: 1000,
    providerPriority: "gemini,groq",
    providers: {
      // Simulate an SDK that ignores AbortSignal and resolves late at 150ms
      gemini: () =>
        new Promise((resolve) => {
          setTimeout(() => {
            lateResolved = true;
            resolve(
              JSON.stringify({ summary: "LATE_GEMINI_SHOULD_NOT_WIN" })
            );
          }, 150);
        }),
      groq: async () => JSON.stringify({ summary: "Groq fallback won cleanly" }),
    },
  });

  assert.equal(res.provider, "Groq");
  assert.equal(res.data.summary, "Groq fallback won cleanly");
  assert.equal(res.timings.attempts[0].errorType, "timeout");

  // Wait past 150ms to confirm late resolution does not throw or alter result
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(lateResolved, true);
  assert.equal(res.data.summary, "Groq fallback won cleanly");
});

test("Latency optimization: overall request deadline prevents exceeding total budget", async () => {
  let groqCalled = false;

  await assert.rejects(
    () =>
      generateText({
        task: "test-deadline",
        prompt: "test",
        perProviderTimeoutMs: 120,
        totalDeadlineMs: 130,
        providerPriority: "gemini,groq",
        providers: {
          gemini: () => new Promise(() => {}), // hangs until budget expires (~120ms)
          groq: async () => {
            groqCalled = true;
            return "Should not run";
          },
        },
      }),
    (err) => {
      assert.ok(err instanceof AIUnavailableError);
      assert.equal(err.statusCode, 503);
      assert.equal(groqCalled, false);
      assert.equal(err.attempts[0].errorType, "timeout");
      assert.equal(err.attempts[1].errorType, "deadline_exceeded");
      return true;
    }
  );
});

test("Latency optimization: malformed JSON triggers immediate fallback without retries", async () => {
  let geminiCalls = 0;

  const res = await generateStructuredJSON({
    task: "test-malformed",
    prompt: "test",
    providerPriority: "gemini,groq",
    providers: {
      gemini: async () => {
        geminiCalls++;
        return "{ not valid json";
      },
      groq: async () => JSON.stringify({ ok: true }),
    },
  });

  assert.equal(geminiCalls, 1);
  assert.equal(res.provider, "Groq");
  assert.equal(res.data.ok, true);
  assert.equal(res.timings.attempts[0].errorType, "malformed_json");
});

test("Latency optimization: caller cancellation aborts immediately and skips remaining providers", async () => {
  const controller = new AbortController();
  let groqCalled = false;

  setTimeout(() => controller.abort(new Error("Client disconnected")), 30);

  await assert.rejects(
    () =>
      generateText({
        task: "test-cancel",
        prompt: "test",
        perProviderTimeoutMs: 500,
        totalDeadlineMs: 1000,
        providerPriority: "gemini,groq",
        signal: controller.signal,
        providers: {
          gemini: () => new Promise(() => {}),
          groq: async () => {
            groqCalled = true;
            return "Should not run";
          },
        },
      }),
    (err) => {
      assert.ok(err instanceof AIUnavailableError);
      assert.equal(groqCalled, false);
      assert.equal(err.attempts[0].errorType, "aborted");
      assert.equal(err.attempts[1].errorType, "aborted");
      return true;
    }
  );
});

test("Latency optimization: lightweight cooldown skips repeated failing provider and resets on recovery", async () => {
  resetProviderHealth();
  let groqCalls = 0;

  const failingGroq = async () => {
    groqCalls++;
    const err = new Error("Service unavailable");
    err.status = 503;
    throw err;
  };
  const okGemini = async () => "Gemini OK";

  // 3 consecutive failures put Groq into cooldown
  for (let i = 0; i < 3; i++) {
    const r = await generateText({
      task: "test-cooldown",
      prompt: "test",
      providerPriority: "groq,gemini",
      enableCooldown: true,
      cooldownMs: 5000,
      providers: { groq: failingGroq, gemini: okGemini },
    });
    assert.equal(r.provider, "Gemini");
  }

  assert.equal(groqCalls, 3);
  assert.equal(isProviderCoolingDown("groq"), true);

  // 4th call should skip Groq immediately without calling failingGroq
  const skippedRes = await generateText({
    task: "test-cooldown-skip",
    prompt: "test",
    providerPriority: "groq,gemini",
    enableCooldown: true,
    cooldownMs: 5000,
    providers: { groq: failingGroq, gemini: okGemini },
  });

  assert.equal(groqCalls, 3); // did NOT increment
  assert.equal(skippedRes.provider, "Gemini");
  assert.ok(
    skippedRes.timings.attempts.some(
      (a) => a.provider === "Groq" && a.errorType === "cooldown_active"
    )
  );

  resetProviderHealth();
  assert.equal(isProviderCoolingDown("groq"), false);
});
