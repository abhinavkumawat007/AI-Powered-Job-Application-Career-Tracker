import {
  buildResumePatchPayload,
  deepEqual,
  normalizeResumeDocument,
} from "./resumeEditorState.js";

export const DEFAULT_AUTOSAVE_DEBOUNCE_MS = 1500;
export const LIST_SEARCH_DEBOUNCE_MS = 300;
export const AUTOSAVE_PREF_PREFIX = "careerai_resume_autosave_enabled";

export const LIST_SORT_OPTIONS = Object.freeze([
  { value: "updated_desc", label: "Recently updated" },
  { value: "updated_asc", label: "Oldest updated" },
  { value: "created_desc", label: "Newest created" },
  { value: "created_asc", label: "Oldest created" },
  { value: "title_asc", label: "Title (A–Z)" },
  { value: "title_desc", label: "Title (Z–A)" },
]);

export function generateClientIdempotencyKey(prefix = "req") {
  const cleanPrefix = String(prefix || "req").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 12) || "req";
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `${cleanPrefix}_${globalThis.crypto.randomUUID().replace(/-/g, "")}`.slice(0, 64);
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `${cleanPrefix}_${Date.now().toString(36)}_${rand}`.slice(0, 64);
}

export function getAutosavePreferenceKey(user) {
  const rawId = user?.id ?? user?._id ?? null;
  if (rawId === null || rawId === undefined) return null;
  const cleanId = String(rawId).trim();
  return cleanId ? `${AUTOSAVE_PREF_PREFIX}:${cleanId}` : null;
}

export function readScopedAutosavePreference(
  user,
  storage = typeof localStorage !== "undefined" ? localStorage : null
) {
  if (!storage) return true;
  const key = getAutosavePreferenceKey(user);
  if (!key) return true;
  try {
    const raw = storage.getItem(key);
    if (raw === "false") return false;
    if (raw === "true") return true;
    return true;
  } catch {
    return true;
  }
}

export function writeScopedAutosavePreference(
  user,
  enabled,
  storage = typeof localStorage !== "undefined" ? localStorage : null
) {
  if (!storage) return;
  const key = getAutosavePreferenceKey(user);
  if (!key) return;
  try {
    storage.setItem(key, enabled ? "true" : "false");
  } catch {
    // Ignore storage quota or private-browsing failures for non-essential preference
  }
}

export function evaluateAutosaveEligibility({
  mode,
  savedResume,
  draft,
  dirty,
  validationValid,
  autosaveEnabled,
  saving,
  conflict,
  uncertainSave,
  remoteDeleted,
  isOffline,
}) {
  if (mode !== "editor" || !savedResume?._id || !draft) {
    return { shouldSchedule: false, pauseReason: "no_resume" };
  }
  if (conflict) {
    return { shouldSchedule: false, pauseReason: "conflict" };
  }
  if (remoteDeleted) {
    return { shouldSchedule: false, pauseReason: "deleted" };
  }
  if (uncertainSave) {
    return { shouldSchedule: false, pauseReason: "uncertain" };
  }
  if (!dirty) {
    return { shouldSchedule: false, pauseReason: "clean" };
  }
  if (isOffline) {
    return { shouldSchedule: false, pauseReason: "offline" };
  }
  if (!validationValid) {
    return { shouldSchedule: false, pauseReason: "validation" };
  }
  if (!autosaveEnabled) {
    return { shouldSchedule: false, pauseReason: "disabled" };
  }
  if (saving) {
    return { shouldSchedule: false, pauseReason: "saving" };
  }
  return { shouldSchedule: true, pauseReason: null };
}

function trimComparableLeaves(value) {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(trimComparableLeaves);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) {
      if (value[key] !== undefined) {
        out[key] = trimComparableLeaves(value[key]);
      }
    }
    return out;
  }
  return value;
}

function toTrimmedComparableProjection(doc) {
  if (!doc) return null;
  const norm = normalizeResumeDocument(doc);
  return trimComparableLeaves({
    title: (norm.title || "").trim() || "Untitled Resume",
    templateId: norm.templateId,
    personalInfo: norm.personalInfo,
    summary: norm.summary,
    education: norm.education,
    technicalSkills: norm.technicalSkills,
    experience: norm.experience,
    projects: norm.projects,
    certifications: norm.certifications,
    achievements: norm.achievements,
    languages: norm.languages,
    customSections: norm.customSections,
    sectionMeta: norm.sectionMeta,
    templateSettings: norm.templateSettings,
  });
}

/**
 * Compares the fetched server document against both the last confirmed snapshot and the
 * attempted submitted snapshot so lost-response writes are detected instead of treated
 * blindly as conflicts or silently retried.
 */
export function analyzeUncertainServerState({
  savedResume,
  submittedSnapshot,
  serverResume,
  expectedBaseRevision,
}) {
  if (!serverResume) {
    return { outcome: "remote_deleted", currentRevision: null };
  }

  const serverRev = serverResume.revision;
  const serverProj = toTrimmedComparableProjection(serverResume);
  const submittedProj = submittedSnapshot
    ? toTrimmedComparableProjection(submittedSnapshot)
    : null;
  const baseRev = Number.isSafeInteger(expectedBaseRevision)
    ? expectedBaseRevision
    : savedResume?.revision;

  if (submittedProj && deepEqual(serverProj, submittedProj)) {
    return {
      outcome: "already_applied",
      currentRevision: serverRev,
      serverResume,
    };
  }

  if (typeof serverRev === "number" && typeof baseRev === "number" && serverRev === baseRev) {
    const hasPendingPatch =
      savedResume && submittedSnapshot
        ? Boolean(buildResumePatchPayload(savedResume, submittedSnapshot, baseRev))
        : false;
    return {
      outcome: hasPendingPatch ? "not_applied" : "unchanged",
      currentRevision: serverRev,
      serverResume,
    };
  }

  return {
    outcome: "conflict",
    currentRevision: serverRev,
    serverResume,
  };
}

export function formatLastSavedTime(isoString) {
  if (!isoString) return "";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function deriveSaveStatusDisplay({
  saving,
  conflict,
  remoteDeleted,
  uncertainSave,
  isOffline,
  dirty,
  autosaveEnabled,
  validationErrorCount = 0,
  saveError = "",
  lastSavedAt = null,
}) {
  const lastSavedTime = formatLastSavedTime(lastSavedAt);
  const lastSavedLabel = lastSavedTime ? `Last saved ${lastSavedTime}` : "";

  if (saving) {
    return {
      code: "saving",
      label: "Saving",
      badgeText: "Saving...",
      tone: "neutral",
      lastSavedLabel,
      announceKey: "saving",
      announceText: "Saving resume changes.",
    };
  }

  if (conflict) {
    return {
      code: "revision_conflict",
      label: "Revision conflict",
      badgeText: `Revision conflict (Rev ${conflict.currentRevision})`,
      tone: "error",
      lastSavedLabel,
      announceKey: `conflict:${conflict.currentRevision}`,
      announceText: `Revision conflict detected. Server holds revision ${conflict.currentRevision}.`,
    };
  }

  if (remoteDeleted || (saveError && !uncertainSave && validationErrorCount === 0)) {
    return {
      code: "save_failed",
      label: "Save failed",
      badgeText: "Save failed",
      tone: "error",
      lastSavedLabel,
      announceKey: remoteDeleted ? "save_failed:deleted" : "save_failed:error",
      announceText: saveError || "Failed to save resume changes.",
    };
  }

  if (uncertainSave) {
    return {
      code: "uncertain",
      label: "Save status unconfirmed",
      badgeText: "Save status unconfirmed",
      tone: "warning",
      lastSavedLabel,
      announceKey: "uncertain",
      announceText: "Save status unconfirmed. Check server status before retrying.",
    };
  }

  if (isOffline) {
    return {
      code: "offline",
      label: "Offline",
      badgeText: dirty ? "Offline · Unsaved" : "Offline",
      tone: "warning",
      lastSavedLabel,
      announceKey: `offline:${Boolean(dirty)}`,
      announceText: dirty
        ? "Offline. Changes stay in your current browser tab until connection returns."
        : "Offline.",
    };
  }

  if (validationErrorCount > 0) {
    return {
      code: "autosave_paused",
      label: "Autosave paused",
      badgeText: `Autosave paused (${validationErrorCount} issue${validationErrorCount > 1 ? "s" : ""})`,
      tone: "error",
      lastSavedLabel,
      announceKey: `paused:validation:${validationErrorCount}`,
      announceText: "Autosave paused due to validation errors.",
    };
  }

  if (dirty && !autosaveEnabled) {
    return {
      code: "autosave_paused",
      label: "Autosave paused",
      badgeText: "Autosave paused",
      tone: "warning",
      lastSavedLabel,
      announceKey: "paused:disabled",
      announceText: "Unsaved changes present with autosave turned off.",
    };
  }

  if (dirty) {
    return {
      code: "unsaved",
      label: "Unsaved changes",
      badgeText: "Unsaved changes",
      tone: "warning",
      lastSavedLabel,
      announceKey: "unsaved",
      announceText: "",
    };
  }

  return {
    code: "saved",
    label: "Saved",
    badgeText: "Saved",
    tone: "success",
    lastSavedLabel,
    announceKey: `saved:${lastSavedAt || ""}`,
    announceText: "All resume changes saved.",
  };
}
