import { syncDraftBulletKeys } from "./resumeAiImprove.js";
import {
  BUILT_IN_SECTION_KEYS,
  FIXED_RESUME_TEMPLATE_ID,
  RESUME_SCHEMA_VERSION,
  createDefaultTemplateSettings,
  createEmptyResumeDraft,
} from "./resumeTemplateSchema.js";

export function deepClone(value) {
  if (typeof globalThis.structuredClone === "function") {
    return globalThis.structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

export function normalizeResumeDocument(raw = {}) {
  const defaults = createEmptyResumeDraft();
  const pi = raw.personalInfo || {};
  const customSections = Array.isArray(raw.customSections)
    ? deepClone(raw.customSections)
    : [];

  const validKeys = [
    ...BUILT_IN_SECTION_KEYS,
    ...customSections.map((s) => s.id).filter(Boolean),
  ];
  const validSet = new Set(validKeys);

  const rawOrder = Array.isArray(raw.sectionMeta?.order)
    ? raw.sectionMeta.order
    : BUILT_IN_SECTION_KEYS;
  const order = [];
  const seenOrder = new Set();
  for (const key of rawOrder) {
    if (validSet.has(key) && !seenOrder.has(key)) {
      seenOrder.add(key);
      order.push(key);
    }
  }
  for (const key of validKeys) {
    if (!seenOrder.has(key)) {
      seenOrder.add(key);
      order.push(key);
    }
  }

  const rawHidden = Array.isArray(raw.sectionMeta?.hiddenSections)
    ? raw.sectionMeta.hiddenSections
    : [];
  const hiddenSections = [...new Set(rawHidden.filter((k) => validSet.has(k)))];

  const customTitles = {};
  if (raw.sectionMeta?.customTitles && typeof raw.sectionMeta.customTitles === "object") {
    for (const [k, v] of Object.entries(raw.sectionMeta.customTitles)) {
      if (validSet.has(k) && typeof v === "string" && v.trim()) {
        customTitles[k] = v;
      }
    }
  }

  return {
    _id: raw._id || undefined,
    title: typeof raw.title === "string" ? raw.title : defaults.title,
    templateId: raw.templateId || FIXED_RESUME_TEMPLATE_ID,
    schemaVersion: raw.schemaVersion || RESUME_SCHEMA_VERSION,
    revision: Number.isSafeInteger(raw.revision) ? raw.revision : 1,
    personalInfo: {
      fullName: pi.fullName ?? "",
      professionalTitle: pi.professionalTitle ?? "",
      email: pi.email ?? "",
      phone: pi.phone ?? "",
      location: pi.location ?? "",
      linkedin: pi.linkedin ?? "",
      github: pi.github ?? "",
      portfolio: pi.portfolio ?? "",
      additionalLinks: Array.isArray(pi.additionalLinks)
        ? deepClone(pi.additionalLinks)
        : [],
    },
    summary: typeof raw.summary === "string" ? raw.summary : "",
    education: Array.isArray(raw.education) ? deepClone(raw.education) : [],
    technicalSkills: Array.isArray(raw.technicalSkills)
      ? deepClone(raw.technicalSkills)
      : [],
    experience: Array.isArray(raw.experience) ? deepClone(raw.experience) : [],
    projects: Array.isArray(raw.projects) ? deepClone(raw.projects) : [],
    certifications: Array.isArray(raw.certifications)
      ? deepClone(raw.certifications)
      : [],
    achievements: Array.isArray(raw.achievements)
      ? deepClone(raw.achievements)
      : [],
    languages: Array.isArray(raw.languages) ? deepClone(raw.languages) : [],
    customSections,
    sectionMeta: {
      order,
      hiddenSections,
      customTitles,
    },
    templateSettings: {
      ...createDefaultTemplateSettings(),
      ...(raw.templateSettings || {}),
    },
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }
  return true;
}

const EDITABLE_ARRAY_SECTIONS = [
  "education",
  "technicalSkills",
  "experience",
  "projects",
  "certifications",
  "achievements",
  "languages",
  "customSections",
];

const PERSONAL_SCALAR_KEYS = [
  "fullName",
  "professionalTitle",
  "email",
  "phone",
  "location",
  "linkedin",
  "github",
  "portfolio",
];

function extractEditableProjection(doc) {
  if (!doc) return null;
  const norm = normalizeResumeDocument(doc);
  return {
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
  };
}

export function isDraftDirty(savedResume, draft) {
  if (!savedResume || !draft) return false;
  return !deepEqual(
    extractEditableProjection(savedResume),
    extractEditableProjection(draft)
  );
}

/**
 * Keeps sectionMeta synchronized when customSections entries are added or removed.
 */
export function reconcileSectionMetaWithCustomSections(sectionMeta, customSections = []) {
  const validKeys = [
    ...BUILT_IN_SECTION_KEYS,
    ...customSections.map((s) => s.id).filter(Boolean),
  ];
  const validSet = new Set(validKeys);

  const nextOrder = [];
  const seen = new Set();
  for (const k of sectionMeta?.order || BUILT_IN_SECTION_KEYS) {
    if (validSet.has(k) && !seen.has(k)) {
      seen.add(k);
      nextOrder.push(k);
    }
  }
  for (const k of validKeys) {
    if (!seen.has(k)) {
      seen.add(k);
      nextOrder.push(k);
    }
  }

  const nextHidden = (sectionMeta?.hiddenSections || []).filter((k) => validSet.has(k));
  const nextTitles = {};
  for (const [k, v] of Object.entries(sectionMeta?.customTitles || {})) {
    if (validSet.has(k) && typeof v === "string" && v.length > 0) {
      nextTitles[k] = v;
    }
  }

  return {
    order: nextOrder,
    hiddenSections: nextHidden,
    customTitles: nextTitles,
  };
}

/**
 * Constructs a minimal PATCH payload honoring Phase 2.1 backend semantics:
 * - Always sends baseRevision (positive integer).
 * - Never sends server-owned root fields (_id, id, user, revision, schemaVersion, timestamps).
 * - Sends only changed scalar values, partial personalInfo/sectionMeta updates, and full
 *   replacements for changed section arrays (including explicit []).
 * - Returns null when there are zero changes compared to savedResume.
 */
export function buildResumePatchPayload(savedResume, draft, baseRevision) {
  if (!savedResume || !draft) return null;
  const base = normalizeResumeDocument(savedResume);
  const next = normalizeResumeDocument(draft);
  const patch = {};
  let hasChanges = false;

  const baseTitle = (base.title || "").trim() || "Untitled Resume";
  const nextTitle = (next.title || "").trim() || "Untitled Resume";
  if (nextTitle !== baseTitle) {
    patch.title = nextTitle;
    hasChanges = true;
  }

  if (next.templateId !== base.templateId) {
    patch.templateId = next.templateId;
    hasChanges = true;
  }

  if (next.summary !== base.summary) {
    patch.summary = next.summary;
    hasChanges = true;
  }

  const personalPatch = {};
  for (const k of PERSONAL_SCALAR_KEYS) {
    if ((next.personalInfo[k] ?? "") !== (base.personalInfo[k] ?? "")) {
      personalPatch[k] = next.personalInfo[k] ?? "";
    }
  }
  if (!deepEqual(next.personalInfo.additionalLinks, base.personalInfo.additionalLinks)) {
    personalPatch.additionalLinks = deepClone(next.personalInfo.additionalLinks);
  }
  if (Object.keys(personalPatch).length > 0) {
    patch.personalInfo = personalPatch;
    hasChanges = true;
  }

  for (const secKey of EDITABLE_ARRAY_SECTIONS) {
    if (!deepEqual(next[secKey], base[secKey])) {
      patch[secKey] = deepClone(next[secKey]);
      hasChanges = true;
    }
  }

  const metaPatch = {};
  if (!deepEqual(next.sectionMeta.order, base.sectionMeta.order)) {
    metaPatch.order = [...next.sectionMeta.order];
  }
  if (!deepEqual(next.sectionMeta.hiddenSections, base.sectionMeta.hiddenSections)) {
    metaPatch.hiddenSections = [...next.sectionMeta.hiddenSections];
  }
  const titlePatch = {};
  const customIdsNext = new Set(next.customSections.map((s) => s.id));
  const baseTitles = base.sectionMeta.customTitles || {};
  const nextTitles = next.sectionMeta.customTitles || {};
  const allTitleKeys = new Set([
    ...Object.keys(baseTitles),
    ...Object.keys(nextTitles),
  ]);
  for (const k of allTitleKeys) {
    const prevVal = baseTitles[k] ?? "";
    const currVal = nextTitles[k] ?? "";
    // Only send active keys or explicit null removals for remaining sections.
    if (prevVal !== currVal && (BUILT_IN_SECTION_KEYS.includes(k) || customIdsNext.has(k))) {
      titlePatch[k] = currVal ? currVal : null;
    }
  }
  if (Object.keys(titlePatch).length > 0) {
    metaPatch.customTitles = titlePatch;
  }
  if (Object.keys(metaPatch).length > 0) {
    patch.sectionMeta = metaPatch;
    hasChanges = true;
  }

  const settingPatch = {};
  const settingKeys = new Set([
    ...Object.keys(base.templateSettings || {}),
    ...Object.keys(next.templateSettings || {}),
  ]);
  for (const key of settingKeys) {
    if (!deepEqual(next.templateSettings[key], base.templateSettings[key])) {
      settingPatch[key] = next.templateSettings[key];
    }
  }
  if (Object.keys(settingPatch).length > 0) {
    patch.templateSettings = settingPatch;
    hasChanges = true;
  }

  if (!hasChanges) return null;

  return {
    baseRevision,
    ...patch,
  };
}

/**
 * Reconciles a successful server save response with any local edits made while the
 * PATCH request was in flight, using stable entry IDs rather than array indexes.
 */
export function reconcileSaveSuccess({ submittedSnapshot, serverResume, currentDraft }) {
  const normalizedServer = normalizeResumeDocument(serverResume);
  if (!submittedSnapshot || !currentDraft) {
    return normalizedServer;
  }

  const submitted = normalizeResumeDocument(submittedSnapshot);
  const current = normalizeResumeDocument(currentDraft);
  const reconciled = deepClone(normalizedServer);

  // Scalars
  if (current.title !== submitted.title) reconciled.title = current.title;
  if (current.summary !== submitted.summary) reconciled.summary = current.summary;
  if (current.templateId !== submitted.templateId) {
    reconciled.templateId = current.templateId;
  }

  // Personal info scalars + additionalLinks
  for (const k of PERSONAL_SCALAR_KEYS) {
    if ((current.personalInfo[k] ?? "") !== (submitted.personalInfo[k] ?? "")) {
      reconciled.personalInfo[k] = current.personalInfo[k];
    }
  }
  if (!deepEqual(current.personalInfo.additionalLinks, submitted.personalInfo.additionalLinks)) {
    reconciled.personalInfo.additionalLinks = reconcileArrayById(
      submitted.personalInfo.additionalLinks,
      normalizedServer.personalInfo.additionalLinks,
      current.personalInfo.additionalLinks
    );
  }

  // Repeatable sections by stable entry ID
  for (const secKey of EDITABLE_ARRAY_SECTIONS) {
    if (!deepEqual(current[secKey], submitted[secKey])) {
      reconciled[secKey] = reconcileArrayById(
        submitted[secKey],
        normalizedServer[secKey],
        current[secKey]
      );
    }
  }

  // Section metadata reconciliation
  if (!deepEqual(current.sectionMeta.order, submitted.sectionMeta.order)) {
    reconciled.sectionMeta.order = [...current.sectionMeta.order];
  }
  if (
    !deepEqual(
      current.sectionMeta.hiddenSections,
      submitted.sectionMeta.hiddenSections
    )
  ) {
    reconciled.sectionMeta.hiddenSections = [...current.sectionMeta.hiddenSections];
  }
  if (
    !deepEqual(current.sectionMeta.customTitles, submitted.sectionMeta.customTitles)
  ) {
    const mergedTitles = { ...(normalizedServer.sectionMeta.customTitles || {}) };
    const subTitles = submitted.sectionMeta.customTitles || {};
    const curTitles = current.sectionMeta.customTitles || {};
    for (const k of new Set([...Object.keys(subTitles), ...Object.keys(curTitles)])) {
      if ((curTitles[k] ?? "") !== (subTitles[k] ?? "")) {
        if (curTitles[k]) mergedTitles[k] = curTitles[k];
        else delete mergedTitles[k];
      }
    }
    reconciled.sectionMeta.customTitles = mergedTitles;
  }

  reconciled.sectionMeta = reconcileSectionMetaWithCustomSections(
    reconciled.sectionMeta,
    reconciled.customSections
  );

  // Key-by-key templateSettings reconciliation for mid-save formatting changes
  const tsKeys = new Set([
    ...Object.keys(submitted.templateSettings || {}),
    ...Object.keys(current.templateSettings || {}),
  ]);
  for (const k of tsKeys) {
    if (!deepEqual(current.templateSettings?.[k], submitted.templateSettings?.[k])) {
      reconciled.templateSettings[k] = current.templateSettings[k];
    }
  }

  return reconciled;
}

function reconcileArrayById(submittedArr = [], serverArr = [], currentArr = []) {
  const submittedMap = new Map(submittedArr.map((item) => [item.id, item]));
  const serverMap = new Map(serverArr.map((item) => [item.id, item]));

  return currentArr.map((curItem) => {
    const subItem = submittedMap.get(curItem.id);
    const srvItem = serverMap.get(curItem.id);

    // Newly added mid-save (absent in submittedMap)
    if (!subItem) return deepClone(curItem);
    // Untouched mid-save -> take server canonical item
    if (deepEqual(curItem, subItem)) return deepClone(srvItem || curItem);
    // Modified mid-save -> preserve mid-save edits per key where changed from submitted
    if (!srvItem) return deepClone(curItem);

    const nextItem = deepClone(srvItem);
    for (const key of Object.keys(curItem)) {
      if (!deepEqual(curItem[key], subItem[key])) {
        nextItem[key] = deepClone(curItem[key]);
      }
    }
    return nextItem;
  });
}

export function createInitialEditorState() {
  return {
    mode: "list", // "list" | "editor"
    resumes: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    loadingList: false,
    loadingMore: false,
    listError: "",
    creating: false,
    deletingId: null,
    loadingResume: false,
    loadError: "",
    savedResume: null,
    draft: null,
    bulletKeys: {},
    revision: 1,
    activeSection: "personalInfo",
    saving: false,
    savingSnapshot: null,
    saveError: "",
    uncertainSave: false,
    unchangedNotice: false,
    lastSavedAt: null,
    validationErrors: {},
    conflict: null,
    conflictModalOpen: false,
    remoteDeleted: false,
  };
}

export function resumeEditorReducer(state, action) {
  switch (action.type) {
    case "RESET_SESSION":
      return createInitialEditorState();

    case "LIST_START":
      return {
        ...state,
        loadingList: !action.append,
        loadingMore: Boolean(action.append),
        listError: "",
      };

    case "LIST_SUCCESS": {
      const incoming = Array.isArray(action.resumes) ? action.resumes : [];
      const mergedList = action.append
        ? [
            ...state.resumes,
            ...incoming.filter((r) => !state.resumes.some((e) => e._id === r._id)),
          ]
        : incoming;
      return {
        ...state,
        resumes: mergedList,
        pagination: action.pagination || state.pagination,
        loadingList: false,
        loadingMore: false,
        listError: "",
      };
    }

    case "LIST_ERROR":
      return {
        ...state,
        loadingList: false,
        loadingMore: false,
        listError: action.error || "Failed to load saved resumes.",
      };

    case "CREATE_START":
      return { ...state, creating: true, listError: "", loadError: "" };

    case "CREATE_ERROR":
      return { ...state, creating: false, listError: action.error || "Failed to create draft." };

    case "DELETE_START":
      return { ...state, deletingId: action.resumeId, listError: "" };

    case "DELETE_SUCCESS":
      return {
        ...state,
        deletingId: null,
        resumes: state.resumes.filter((r) => r._id !== action.resumeId),
        pagination: {
          ...state.pagination,
          total: Math.max(0, (state.pagination.total || 1) - 1),
        },
      };

    case "DELETE_ERROR":
      return {
        ...state,
        deletingId: null,
        listError: action.error || "Failed to delete resume.",
      };

    case "OPEN_START":
      return {
        ...state,
        loadingResume: true,
        loadError: "",
        saveError: "",
        conflict: null,
        uncertainSave: false,
        validationErrors: {},
      };

    case "OPEN_SUCCESS": {
      const normalized = normalizeResumeDocument(action.resume);
      const nextDraft = deepClone(normalized);
      return {
        ...state,
        mode: "editor",
        creating: false,
        loadingResume: false,
        loadError: "",
        savedResume: deepClone(normalized),
        draft: nextDraft,
        bulletKeys: syncDraftBulletKeys(nextDraft),
        revision: normalized.revision,
        activeSection: "personalInfo",
        saving: false,
        savingSnapshot: null,
        saveError: "",
        uncertainSave: false,
        unchangedNotice: false,
        lastSavedAt: normalized.updatedAt || null,
        validationErrors: {},
        conflict: null,
        conflictModalOpen: false,
        remoteDeleted: false,
      };
    }

    case "OPEN_ERROR":
      return {
        ...state,
        creating: false,
        loadingResume: false,
        loadError: action.error || "Failed to open resume.",
      };

    case "RETURN_TO_LIST":
      return {
        ...state,
        mode: "list",
        savedResume: null,
        draft: null,
        bulletKeys: {},
        revision: 1,
        saving: false,
        savingSnapshot: null,
        saveError: "",
        uncertainSave: false,
        unchangedNotice: false,
        lastSavedAt: null,
        validationErrors: {},
        conflict: null,
        conflictModalOpen: false,
        remoteDeleted: false,
      };

    case "SET_ACTIVE_SECTION":
      return { ...state, activeSection: action.sectionKey };

    case "UPDATE_DRAFT": {
      if (!state.draft) return state;
      const rawNext =
        typeof action.updater === "function"
          ? action.updater(state.draft)
          : { ...state.draft, ...action.updater };
      const reconciledMeta = reconcileSectionMetaWithCustomSections(
        rawNext.sectionMeta,
        rawNext.customSections
      );
      const nextDraft = {
        ...rawNext,
        sectionMeta: reconciledMeta,
      };
      const nextValidation = { ...state.validationErrors };
      if (action.clearErrorKey) {
        delete nextValidation[action.clearErrorKey];
      } else if (action.clearAllErrors) {
        for (const k of Object.keys(nextValidation)) delete nextValidation[k];
      }
      return {
        ...state,
        draft: nextDraft,
        bulletKeys: syncDraftBulletKeys(nextDraft, state.bulletKeys, action.bulletOp || null),
        unchangedNotice: false,
        validationErrors: nextValidation,
      };
    }

    case "SET_VALIDATION_ERRORS":
      return {
        ...state,
        validationErrors: action.errors || {},
        saveError: action.message || "",
        activeSection: action.focusSection || state.activeSection,
      };

    case "SAVE_START":
      return {
        ...state,
        saving: true,
        savingSnapshot: deepClone(action.snapshot),
        saveError: "",
        uncertainSave: false,
        unchangedNotice: false,
        validationErrors: {},
      };

    case "SAVE_SUCCESS": {
      const reconciledDraft = reconcileSaveSuccess({
        submittedSnapshot: action.submittedSnapshot ?? state.savingSnapshot,
        serverResume: action.resume,
        currentDraft: state.draft,
      });
      const normalizedServer = normalizeResumeDocument(action.resume);
      return {
        ...state,
        saving: false,
        savingSnapshot: null,
        savedResume: normalizedServer,
        draft: reconciledDraft,
        bulletKeys: syncDraftBulletKeys(reconciledDraft, state.bulletKeys),
        revision: normalizedServer.revision,
        saveError: "",
        uncertainSave: false,
        remoteDeleted: false,
        unchangedNotice: Boolean(action.unchanged),
        lastSavedAt: normalizedServer.updatedAt || new Date().toISOString(),
        conflict: null,
        conflictModalOpen: false,
      };
    }

    case "SAVE_CONFLICT":
      return {
        ...state,
        saving: false,
        savingSnapshot: null,
        saveError: "",
        uncertainSave: false,
        conflict: {
          currentRevision: action.currentRevision,
          message:
            action.message ||
            "This resume was updated elsewhere. Reload the latest version or keep your local draft to inspect before overwriting.",
        },
        conflictModalOpen: true,
      };

    case "DISMISS_CONFLICT":
      return { ...state, conflictModalOpen: false };

    case "OPEN_CONFLICT_MODAL":
      return state.conflict ? { ...state, conflictModalOpen: true } : state;

    case "SAVE_ERROR":
      return {
        ...state,
        saving: false,
        savingSnapshot: null,
        saveError: action.error || "Failed to save resume.",
        uncertainSave: Boolean(action.uncertain),
        remoteDeleted: Boolean(action.remoteDeleted),
        activeSection: action.focusSection || state.activeSection,
      };

    case "SET_REMOTE_DELETED":
      return {
        ...state,
        saving: false,
        savingSnapshot: null,
        uncertainSave: false,
        remoteDeleted: true,
        saveError:
          action.message ||
          "This resume no longer exists on the server. Save your local draft as a new copy or return to drafts.",
      };

    case "CLEAR_UNCERTAIN_SAVE":
      return { ...state, uncertainSave: false, saveError: action.keepError ? state.saveError : "" };

    default:
      return state;
  }
}

export function resolveNextSideDrawer(currentDrawer = "none", intent = "close") {
  switch (intent) {
    case "open_design":
      return "design";
    case "open_analysis":
      return "analysis";
    case "toggle_design":
      return currentDrawer === "design" ? "none" : "design";
    case "toggle_analysis":
      return currentDrawer === "analysis" ? "none" : "analysis";
    case "close":
    default:
      return "none";
  }
}
