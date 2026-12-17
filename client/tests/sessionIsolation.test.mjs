import test from "node:test";
import assert from "node:assert/strict";

import api, {
  AUTH_SESSION_EVENT,
  clearAuthStorage,
  getAuthToken,
  getStoredUser,
  setAuthSession,
  subscribeAuthSessionChange,
} from "../src/services/api.js";
import {
  readVersionedAssessmentSummary,
  saveVersionedAssessmentSummary,
} from "../src/lib/assessmentAdapters.js";

function installMockBrowserEnv() {
  const storageMap = new Map();
  const dispatchedEvents = [];

  globalThis.localStorage = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  };

  globalThis.CustomEvent = class MockCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };

  globalThis.window = {
    location: {
      pathname: "/resume-analyzer",
      replaceUrl: null,
      replace(url) {
        this.replaceUrl = url;
      },
    },
    dispatchEvent: (evt) => {
      dispatchedEvents.push(evt);
    },
  };

  return { storageMap, dispatchedEvents };
}

function cleanupMockBrowserEnv() {
  delete globalThis.localStorage;
  delete globalThis.CustomEvent;
  delete globalThis.window;
}

test("BUG-40: logout, 401 session expiration, and account switching emit session reset and isolate user storage", async () => {
  const { storageMap, dispatchedEvents } = installMockBrowserEnv();
  const eventsSeen = [];
  const unsubscribe = subscribeAuthSessionChange((detail) => eventsSeen.push(detail));

  try {
    // 1. User A logs in and stores assessment + notification state
    setAuthSession("tok_a", { id: "user_a", name: "User A", email: "a@example.com" });
    assert.equal(getAuthToken(), "tok_a");
    assert.equal(getStoredUser().id, "user_a");

    saveVersionedAssessmentSummary("user_a", {
      atsCompatibility: {
        score: 96,
        scoreRange: { min: 92, max: 100, isExact: false, displayText: "92–100" },
        assessmentCoverage: 92,
      },
      resumeQuality: {
        score: 88,
        scoreRange: { min: 85, max: 89, isExact: false, displayText: "85–89" },
        assessmentCoverage: 96,
        careerStage: { stage: "early_career" },
      },
    });
    localStorage.setItem("dismissedCareerNotifications_user_a", JSON.stringify(["offer|A"]));

    // 2. Explicit logout clears auth storage & fires "logout" reset event
    clearAuthStorage("logout");
    assert.equal(getAuthToken(), null);
    assert.equal(getStoredUser(), null);
    assert.ok(
      eventsSeen.some((e) => e.reason === "logout"),
      "Expected subscribeAuthSessionChange to receive logout event"
    );
    assert.ok(
      dispatchedEvents.some((e) => e.type === AUTH_SESSION_EVENT && e.detail?.reason === "logout")
    );

    // 3. User B logs in: cannot see User A's assessment or dismissed notifications
    setAuthSession("tok_b", { id: "user_b", name: "User B", email: "b@example.com" });
    assert.equal(readVersionedAssessmentSummary("user_b"), null);
    assert.equal(localStorage.getItem("dismissedCareerNotifications_user_b"), null);
    assert.ok(storageMap.has("dismissedCareerNotifications_user_a"));

    // 4. Switching directly from User B -> User C triggers "account_switched" reset
    setAuthSession("tok_c", { id: "user_c", name: "User C", email: "c@example.com" });
    assert.ok(
      eventsSeen.some((e) => e.reason === "account_switched" && e.userId === "user_c"),
      "Direct account switch must emit account_switched event"
    );

    // 5. Simulated 401 session expiration on a protected endpoint fires "session_expired" and redirects to /login
    const responseRejected = api.interceptors.response.handlers[0].rejected;
    await assert.rejects(
      responseRejected({
        response: { status: 401 },
        config: { url: "/api/resume/analyze" },
      })
    );
    assert.equal(getAuthToken(), null);
    assert.equal(globalThis.window.location.replaceUrl, "/login");
    assert.ok(eventsSeen.some((e) => e.reason === "session_expired"));
  } finally {
    unsubscribe();
    cleanupMockBrowserEnv();
  }
});
