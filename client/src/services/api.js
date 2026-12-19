import axios from "axios";

export const API_BASE_URL =
  import.meta.env?.VITE_API_URL || "http://localhost:5001";

const TOKEN_KEY = "token";
const USER_KEY = "user";
export const AUTH_SESSION_EVENT = "careerai:auth-session-changed";

const authListeners = new Set();

export function subscribeAuthSessionChange(listener) {
  if (typeof listener !== "function") return () => {};
  authListeners.add(listener);
  return () => authListeners.delete(listener);
}

function notifyAuthSessionChange(detail) {
  for (const listener of authListeners) {
    try {
      listener(detail);
    } catch {
      // Never let a listener failure break auth transitions
    }
  }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_EVENT, { detail }));
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const requestUrl = error.config?.url || "";
      const code = error.response?.data?.code;
      const message = String(error.response?.data?.message || "");
      const isPublicAuthEndpoint =
        requestUrl.includes("/api/auth/login") ||
        requestUrl.includes("/api/auth/register") ||
        requestUrl.includes("/api/auth/google") ||
        requestUrl.includes("/api/auth/verify-email") ||
        requestUrl.includes("/api/auth/resend-verification") ||
        requestUrl.includes("/api/auth/forgot-password") ||
        requestUrl.includes("/api/auth/reset-password");
      const isCredentialChallenge =
        (requestUrl.includes("/api/auth/change-password") ||
          requestUrl.includes("/api/auth/link-google") ||
          requestUrl.includes("/api/auth/set-password")) &&
        code !== "SESSION_INVALIDATED" &&
        !message.startsWith("Not authorized");

      if (!isPublicAuthEndpoint && !isCredentialChallenge) {
        clearAuthStorage("session_expired");
        if (
          typeof window !== "undefined" &&
          window.location.pathname !== "/login"
        ) {
          window.location.replace("/login");
        }
      }
    }

    return Promise.reject(error);
  }
);

export function getAuthToken() {
  return typeof localStorage !== "undefined"
    ? localStorage.getItem(TOKEN_KEY)
    : null;
}

export function getStoredUser() {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  if (typeof localStorage === "undefined") return;
  const prevUser = getStoredUser();
  const prevId = prevUser?.id || prevUser?._id || null;
  const nextId = user?.id || user?._id || null;

  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  }
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  if (prevId && nextId && String(prevId) !== String(nextId)) {
    notifyAuthSessionChange({ reason: "account_switched", userId: nextId });
  } else if (nextId && !prevId) {
    notifyAuthSessionChange({ reason: "login", userId: nextId });
  }
}

export function setStoredUser(user) {
  if (user && typeof localStorage !== "undefined") {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
}

export function clearAuthStorage(reason = "logout") {
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
  notifyAuthSessionChange({ reason, userId: null });
}

export default api;
