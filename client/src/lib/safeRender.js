/**
 * Safe rendering and response validation utilities.
 * Ensures malformed or unexpected API shapes never render "[object Object]"
 * or crash React components.
 */

export function toDisplayText(value, fallback = "") {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "object") {
    const preferred =
      value.text ??
      value.description ??
      value.suggestion ??
      value.recommendation ??
      value.title ??
      value.name ??
      value.skill ??
      value.keyword ??
      value.message ??
      value.value;

    if (typeof preferred === "string" && preferred.trim()) {
      const detail =
        value.detail || value.reason || value.explanation || value.description;
      if (
        typeof detail === "string" &&
        detail.trim() &&
        detail.trim() !== preferred.trim()
      ) {
        return `${preferred.trim()}: ${detail.trim()}`;
      }
      return preferred.trim();
    }

    const parts = Object.values(value)
      .filter((v) => typeof v === "string" || typeof v === "number")
      .map((v) => String(v).trim())
      .filter(Boolean);

    return parts.length > 0 ? parts.join(" — ") : fallback;
  }
  return fallback;
}

export function toStringList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => toDisplayText(item).trim())
    .filter(Boolean);
}

export function normalizeSkillEvidenceList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string") {
        return { skill: item.trim(), evidence: "Found in resume" };
      }
      if (item && typeof item === "object") {
        const skill = toDisplayText(item.skill).trim();
        if (!skill) return null;
        return {
          skill,
          evidence: toDisplayText(
            item.evidence,
            "No additional context available"
          ),
        };
      }
      return null;
    })
    .filter(Boolean);
}
