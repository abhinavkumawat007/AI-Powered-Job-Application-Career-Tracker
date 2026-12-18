import api from "../services/api.js";
import { createEntryId, RESUME_LIMITS } from "./resumeTemplateSchema.js";

export const AI_IMPROVE_ACTIONS = Object.freeze([
  {
    key: "improve_wording",
    label: "Improve wording",
    description: "Clearer phrasing & action verbs without changing facts",
  },
  {
    key: "make_concise",
    label: "Make concise",
    description: "Tighten wordiness while keeping technical specifics",
  },
  {
    key: "correct_grammar",
    label: "Correct grammar",
    description: "Fix grammar, spelling & tense consistency minimally",
  },
  {
    key: "professional_tone",
    label: "Professional tone",
    description: "Formal ATS-ready phrasing without exaggerating scope",
  },
]);

export const BUILDER_AI_FIELDS = Object.freeze({
  summary: { fieldType: "summary", maxLength: RESUME_LIMITS.summary, label: "Professional Summary" },
  experience_bullet: {
    fieldType: "experience_bullet",
    maxLength: RESUME_LIMITS.experience.bullet,
    label: "Experience Bullet",
  },
  project_bullet: {
    fieldType: "project_bullet",
    maxLength: RESUME_LIMITS.projects.bullet,
    label: "Project Bullet",
  },
  achievement: {
    fieldType: "achievement",
    maxLength: RESUME_LIMITS.achievements.text,
    label: "Achievement",
  },
  custom_description: {
    fieldType: "custom_description",
    maxLength: RESUME_LIMITS.customSections.description,
    label: "Custom Section Description",
  },
  custom_bullet: {
    fieldType: "custom_bullet",
    maxLength: RESUME_LIMITS.customSections.bullet,
    label: "Custom Section Bullet",
  },
});

const UNSAFE_MARKUP_REGEX =
  /<\s*\/?\s*(?:script|style|iframe|object|embed|svg|img|div|span|p|br|hr|a|ul|li|ol|h[1-6]|table|thead|tbody|tr|td|th|form|input|textarea|button|body|html)\b(?:\s[^>]*)?>|\bon(?:load|error|click|mouseover|focus)\s*=|\bjavascript\s*:/i;

const UNRESOLVED_PLACEHOLDER_REGEX =
  /\[(?:verified\s+(?:percentage|number|metric|count|value|figure)|insert[^\]]*|metric[^\]]*|percentage|number|placeholder[^\]]*)\]|\bTODO\b/i;

export function hasUnsafeAiMarkup(text) {
  return UNSAFE_MARKUP_REGEX.test(String(text || ""));
}

export function hasUnresolvedAiPlaceholders(text) {
  return UNRESOLVED_PLACEHOLDER_REGEX.test(String(text || ""));
}

/**
 * Keeps editor-only stable bullet IDs strictly aligned per entry without modifying persisted draft schema.
 */
export function syncDraftBulletKeys(draft, prevBulletKeys = {}, bulletOp = null) {
  if (!draft || typeof draft !== "object") return {};
  const next = {};
  const prev = prevBulletKeys && typeof prevBulletKeys === "object" ? prevBulletKeys : {};

  const syncList = (entryId, bullets = []) => {
    const arr = Array.isArray(bullets) ? bullets : [];
    if (!entryId) return arr.map(() => createEntryId("bul"));

    const existing = Array.isArray(prev[entryId]) ? [...prev[entryId]] : null;

    if (bulletOp && bulletOp.entryId === entryId && existing) {
      if (bulletOp.type === "add" && existing.length + 1 === arr.length) {
        existing.push(createEntryId("bul"));
        return existing;
      }
      if (bulletOp.type === "update" && existing.length === arr.length) {
        return existing;
      }
      if (bulletOp.type === "move" && existing.length === arr.length) {
        const { index, dir } = bulletOp;
        const target = index + dir;
        if (index >= 0 && target >= 0 && index < existing.length && target < existing.length) {
          [existing[index], existing[target]] = [existing[target], existing[index]];
          return existing;
        }
      }
      if (bulletOp.type === "remove" && existing.length - 1 === arr.length) {
        if (bulletOp.index >= 0 && bulletOp.index < existing.length) {
          existing.splice(bulletOp.index, 1);
          return existing;
        }
      }
    }

    if (existing && existing.length === arr.length) {
      return existing;
    }

    // Preserve prefix IDs or regenerate safely if external mutation altered array length unexpectedly
    return arr.map((_, i) => (existing && existing[i] ? existing[i] : createEntryId("bul")));
  };

  for (const e of Array.isArray(draft.experience) ? draft.experience : []) {
    if (e?.id) next[e.id] = syncList(e.id, e.bullets);
  }
  for (const p of Array.isArray(draft.projects) ? draft.projects : []) {
    if (p?.id) next[p.id] = syncList(p.id, p.bullets);
  }
  for (const cs of Array.isArray(draft.customSections) ? draft.customSections : []) {
    for (const item of Array.isArray(cs?.items) ? cs.items : []) {
      if (item?.id) next[item.id] = syncList(item.id, item.bullets);
    }
  }

  return next;
}

/**
 * Resolves live field value & existence by stable IDs (entryId + bulletId / customSectionId).
 * Never silently falls back to stale array indices if a bulletId was deleted or unrecognized.
 */
export function resolveTargetFieldValue(draft, target, bulletKeys = {}) {
  if (!draft || !target) return { exists: false, currentText: "" };

  if (target.fieldType === "summary" && target.sectionKey === "summary") {
    return {
      exists: true,
      currentText: typeof draft.summary === "string" ? draft.summary : "",
      maxLength: BUILDER_AI_FIELDS.summary.maxLength,
    };
  }

  if (target.fieldType === "achievement" && target.sectionKey === "achievements") {
    const list = Array.isArray(draft.achievements) ? draft.achievements : [];
    const idx = list.findIndex((a) => a?.id === target.entryId);
    if (idx === -1) return { exists: false, currentText: "" };
    return {
      exists: true,
      currentText: typeof list[idx].text === "string" ? list[idx].text : "",
      resolvedEntryIndex: idx,
      maxLength: BUILDER_AI_FIELDS.achievement.maxLength,
    };
  }

  if (target.sectionKey === "experience" && target.fieldType === "experience_bullet") {
    const list = Array.isArray(draft.experience) ? draft.experience : [];
    const eIdx = list.findIndex((e) => e?.id === target.entryId);
    if (eIdx === -1) return { exists: false, currentText: "" };
    const entry = list[eIdx];
    const bullets = Array.isArray(entry.bullets) ? entry.bullets : [];
    const ids = Array.isArray(bulletKeys[entry.id]) ? bulletKeys[entry.id] : [];
    const bIdx = target.bulletId ? ids.indexOf(target.bulletId) : -1;
    if (bIdx === -1 || bIdx >= bullets.length) {
      return { exists: false, currentText: "" };
    }
    return {
      exists: true,
      currentText: typeof bullets[bIdx] === "string" ? bullets[bIdx] : "",
      resolvedEntryIndex: eIdx,
      resolvedBulletIndex: bIdx,
      maxLength: BUILDER_AI_FIELDS.experience_bullet.maxLength,
    };
  }

  if (target.sectionKey === "projects" && target.fieldType === "project_bullet") {
    const list = Array.isArray(draft.projects) ? draft.projects : [];
    const pIdx = list.findIndex((p) => p?.id === target.entryId);
    if (pIdx === -1) return { exists: false, currentText: "" };
    const entry = list[pIdx];
    const bullets = Array.isArray(entry.bullets) ? entry.bullets : [];
    const ids = Array.isArray(bulletKeys[entry.id]) ? bulletKeys[entry.id] : [];
    const bIdx = target.bulletId ? ids.indexOf(target.bulletId) : -1;
    if (bIdx === -1 || bIdx >= bullets.length) {
      return { exists: false, currentText: "" };
    }
    return {
      exists: true,
      currentText: typeof bullets[bIdx] === "string" ? bullets[bIdx] : "",
      resolvedEntryIndex: pIdx,
      resolvedBulletIndex: bIdx,
      maxLength: BUILDER_AI_FIELDS.project_bullet.maxLength,
    };
  }

  if (target.sectionKey === "customSections" && target.customSectionId) {
    const sections = Array.isArray(draft.customSections) ? draft.customSections : [];
    const sIdx = sections.findIndex((s) => s?.id === target.customSectionId);
    if (sIdx === -1) return { exists: false, currentText: "" };
    const items = Array.isArray(sections[sIdx].items) ? sections[sIdx].items : [];
    const iIdx = items.findIndex((it) => it?.id === target.entryId);
    if (iIdx === -1) return { exists: false, currentText: "" };
    const item = items[iIdx];

    if (target.fieldType === "custom_description") {
      return {
        exists: true,
        currentText: typeof item.description === "string" ? item.description : "",
        resolvedSectionIndex: sIdx,
        resolvedEntryIndex: iIdx,
        maxLength: BUILDER_AI_FIELDS.custom_description.maxLength,
      };
    }

    if (target.fieldType === "custom_bullet") {
      const bullets = Array.isArray(item.bullets) ? item.bullets : [];
      const ids = Array.isArray(bulletKeys[item.id]) ? bulletKeys[item.id] : [];
      const bIdx = target.bulletId ? ids.indexOf(target.bulletId) : -1;
      if (bIdx === -1 || bIdx >= bullets.length) {
        return { exists: false, currentText: "" };
      }
      return {
        exists: true,
        currentText: typeof bullets[bIdx] === "string" ? bullets[bIdx] : "",
        resolvedSectionIndex: sIdx,
        resolvedEntryIndex: iIdx,
        resolvedBulletIndex: bIdx,
        maxLength: BUILDER_AI_FIELDS.custom_bullet.maxLength,
      };
    }
  }

  return { exists: false, currentText: "" };
}

/**
 * Extracts bounded optional context ONLY from the single targeted entry.
 * Never includes personalInfo, contact info, hidden sections, or unrelated resume entries.
 * Note: user-entered metadata (e.g. role or project name) may still contain private information.
 */
export function buildOptionalEntryContext(draft, target, sectionTitle = "") {
  if (!draft || !target) return null;

  const snippet = {};
  if (typeof sectionTitle === "string" && sectionTitle.trim()) {
    snippet.sectionTitle = sectionTitle.trim().slice(0, 80);
  }

  if (target.sectionKey === "experience") {
    const entry = (draft.experience || []).find((e) => e?.id === target.entryId);
    if (!entry) return Object.keys(snippet).length > 0 ? snippet : null;
    if (typeof entry.role === "string" && entry.role.trim()) {
      snippet.role = entry.role.trim().slice(0, 120);
    }
    if (typeof entry.employmentType === "string" && entry.employmentType.trim()) {
      snippet.employmentType = entry.employmentType.trim().slice(0, 40);
    }
  } else if (target.sectionKey === "projects") {
    const entry = (draft.projects || []).find((p) => p?.id === target.entryId);
    if (!entry) return Object.keys(snippet).length > 0 ? snippet : null;
    if (typeof entry.projectName === "string" && entry.projectName.trim()) {
      snippet.projectName = entry.projectName.trim().slice(0, 140);
    }
    if (Array.isArray(entry.technologies) && entry.technologies.length > 0) {
      const techs = entry.technologies
        .filter((t) => typeof t === "string" && t.trim())
        .map((t) => t.trim().slice(0, 60))
        .slice(0, 20);
      if (techs.length > 0) snippet.technologies = techs;
    }
  } else if (target.sectionKey === "customSections" && target.customSectionId) {
    const sec = (draft.customSections || []).find((s) => s?.id === target.customSectionId);
    if (sec?.title?.trim()) {
      snippet.sectionTitle = sec.title.trim().slice(0, 80);
    }
  }

  return Object.keys(snippet).length > 0 ? snippet : null;
}

export function formatSharedContextPreview(contextSnippet) {
  if (!contextSnippet || typeof contextSnippet !== "object") return [];
  const parts = [];
  if (contextSnippet.sectionTitle) parts.push(`Section: "${contextSnippet.sectionTitle}"`);
  if (contextSnippet.role) parts.push(`Role: "${contextSnippet.role}"`);
  if (contextSnippet.employmentType) parts.push(`Type: "${contextSnippet.employmentType}"`);
  if (contextSnippet.projectName) parts.push(`Project: "${contextSnippet.projectName}"`);
  if (Array.isArray(contextSnippet.technologies) && contextSnippet.technologies.length > 0) {
    parts.push(`Listed technologies: ${contextSnippet.technologies.join(", ")}`);
  }
  return parts;
}

export function validateAiSuggestionForTarget(suggestion, target) {
  if (!suggestion || typeof suggestion !== "object") {
    return { valid: false, reason: "Missing AI suggestion payload." };
  }
  const improved = typeof suggestion.improved === "string" ? suggestion.improved.trim() : "";
  if (!improved) {
    return { valid: false, reason: "AI returned an empty suggestion." };
  }
  if (hasUnsafeAiMarkup(improved)) {
    return { valid: false, reason: "Suggestion contained unsupported HTML or script markup." };
  }
  const limit = BUILDER_AI_FIELDS[target?.fieldType]?.maxLength;
  if (typeof limit === "number" && improved.length > limit) {
    return {
      valid: false,
      exceedsMaxLength: true,
      maxLength: limit,
      actualLength: improved.length,
      reason: `Suggestion is ${improved.length} characters, exceeding the ${limit}-character field limit.`,
    };
  }
  if (suggestion.exceedsMaxLength) {
    return {
      valid: false,
      exceedsMaxLength: true,
      reason: `Suggestion exceeds the maximum character limit (${limit || "allowed"}).`,
    };
  }
  if (suggestion.hasUnresolvedPlaceholders || hasUnresolvedAiPlaceholders(improved)) {
    return {
      valid: false,
      hasUnresolvedPlaceholders: true,
      reason: "Suggestion contains unresolved placeholders (such as [verified number]). Regenerate or answer the prompt with verified facts instead of applying placeholders.",
    };
  }
  if (
    Array.isArray(suggestion.fabricatedClaimsDetected) &&
    suggestion.fabricatedClaimsDetected.length > 0
  ) {
    return {
      valid: false,
      hasFabricatedClaims: true,
      reason: "Suggestion appears to introduce unverified leadership, credential, or scale claims not in the original text.",
    };
  }
  if (suggestion.canApplySafely === false) {
    return {
      valid: false,
      reason: "Suggestion failed grounding checks and cannot be applied safely.",
    };
  }
  return { valid: true, cleanText: improved };
}

function writeFieldByResolvedTarget(draft, resolved, target, nextValue) {
  if (target.sectionKey === "summary") {
    return { ...draft, summary: nextValue };
  }

  if (target.sectionKey === "achievements") {
    const nextList = draft.achievements.map((a, idx) =>
      idx === resolved.resolvedEntryIndex ? { ...a, text: nextValue } : a
    );
    return { ...draft, achievements: nextList };
  }

  if (target.sectionKey === "experience" || target.sectionKey === "projects") {
    const arr = draft[target.sectionKey];
    const nextArr = arr.map((entry, eIdx) => {
      if (eIdx !== resolved.resolvedEntryIndex) return entry;
      const nextBullets = entry.bullets.map((b, bIdx) =>
        bIdx === resolved.resolvedBulletIndex ? nextValue : b
      );
      return { ...entry, bullets: nextBullets };
    });
    return { ...draft, [target.sectionKey]: nextArr };
  }

  if (target.sectionKey === "customSections") {
    const nextSections = draft.customSections.map((sec, sIdx) => {
      if (sIdx !== resolved.resolvedSectionIndex) return sec;
      const nextItems = sec.items.map((item, iIdx) => {
        if (iIdx !== resolved.resolvedEntryIndex) return item;
        if (target.fieldType === "custom_description") {
          return { ...item, description: nextValue };
        }
        const nextBullets = item.bullets.map((b, bIdx) =>
          bIdx === resolved.resolvedBulletIndex ? nextValue : b
        );
        return { ...item, bullets: nextBullets };
      });
      return { ...sec, items: nextItems };
    });
    return { ...draft, customSections: nextSections };
  }

  return draft;
}

export function applyAiSuggestionToDraft({
  draft,
  resumeId,
  target,
  suggestion,
  originalTextSnapshot,
  bulletKeys = {},
}) {
  const resolved = resolveTargetFieldValue(draft, target, bulletKeys);
  if (!resolved.exists) {
    return {
      ok: false,
      reason: "target_missing",
      message: "The target entry or bullet no longer exists in your resume draft.",
    };
  }

  if (resolved.currentText !== originalTextSnapshot) {
    return {
      ok: false,
      reason: "stale_text",
      message:
        "You edited this field after the AI suggestion was generated. Regenerate to review against your latest text.",
    };
  }

  const check = validateAiSuggestionForTarget(suggestion, target);
  if (!check.valid) {
    return {
      ok: false,
      reason: "invalid_suggestion",
      message: check.reason,
    };
  }

  const nextDraft = writeFieldByResolvedTarget(draft, resolved, target, check.cleanText);

  return {
    ok: true,
    nextDraft,
    undoRecord: {
      resumeId: resumeId || null,
      target: { ...target },
      previousText: resolved.currentText,
      appliedText: check.cleanText,
      fieldLabel: BUILDER_AI_FIELDS[target.fieldType]?.label || "Resume field",
    },
  };
}

export function undoAiSuggestionInDraft({ draft, resumeId, undoRecord, bulletKeys = {} }) {
  if (!draft || !undoRecord?.target) {
    return { ok: false, reason: "no_undo", message: "No AI edit is available to undo." };
  }
  if ((undoRecord.resumeId || null) !== (resumeId || null)) {
    return {
      ok: false,
      reason: "wrong_resume",
      message: "This Undo state belonged to another resume draft.",
    };
  }

  const resolved = resolveTargetFieldValue(draft, undoRecord.target, bulletKeys);
  if (!resolved.exists) {
    return {
      ok: false,
      reason: "target_missing",
      message: "Cannot undo because the target entry or bullet was deleted.",
    };
  }

  if (resolved.currentText !== undoRecord.appliedText) {
    return {
      ok: false,
      reason: "modified_since_apply",
      message:
        "You edited this field after applying the AI suggestion, so Undo was skipped to preserve your newer edits.",
    };
  }

  const nextDraft = writeFieldByResolvedTarget(
    draft,
    resolved,
    undoRecord.target,
    undoRecord.previousText
  );

  return { ok: true, nextDraft };
}

export async function requestFieldImprovement({
  sectionText,
  action = "improve_wording",
  fieldType,
  includeContext = false,
  contextSnippet = null,
  signal,
  postFn = api.post.bind(api),
}) {
  const payload = {
    section: sectionText,
    action,
    fieldType,
    includeContext: Boolean(includeContext && contextSnippet),
  };
  if (includeContext && contextSnippet) {
    payload.contextSnippet = contextSnippet;
  }

  const response = await postFn("/api/resume-improve/improve", payload, { signal });
  const raw = response?.data?.result;
  if (!raw || typeof raw !== "object" || typeof raw.improved !== "string") {
    throw new Error("Received a malformed AI improvement response.");
  }

  return {
    original: typeof raw.original === "string" ? raw.original : sectionText.trim(),
    improved: raw.improved,
    changes: Array.isArray(raw.changes) ? raw.changes.filter((c) => typeof c === "string") : [],
    followUpQuestions: Array.isArray(raw.followUpQuestions)
      ? raw.followUpQuestions.filter((q) => typeof q === "string")
      : [],
    groundingWarnings: Array.isArray(raw.groundingWarnings)
      ? raw.groundingWarnings.filter((w) => typeof w === "string")
      : [],
    action: raw.action || action,
    fieldType: raw.fieldType || fieldType,
    provider: typeof raw.provider === "string" && raw.provider.trim() ? raw.provider.trim() : "AI",
    exceedsMaxLength: Boolean(raw.exceedsMaxLength),
    hasUnresolvedPlaceholders: Boolean(raw.hasUnresolvedPlaceholders),
    fabricatedClaimsDetected: Array.isArray(raw.fabricatedClaimsDetected)
      ? raw.fabricatedClaimsDetected
      : [],
    canApplySafely: raw.canApplySafely !== false,
  };
}
