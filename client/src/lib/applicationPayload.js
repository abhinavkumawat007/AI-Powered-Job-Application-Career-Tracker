export const EDITABLE_APPLICATION_FIELDS = [
  "company",
  "role",
  "jobUrl",
  "location",
  "salary",
  "status",
  "appliedDate",
  "interviewDate",
  "deadline",
  "notes",
  "source",
];

/**
 * Builds a clean, allowlisted application payload for POST /api/applications
 * and PUT /api/applications/:id so server-managed fields (_id, user, timestamps)
 * are never sent back to the API.
 */
export function buildApplicationPayload(sourceObj = {}, { mode = "create" } = {}) {
  const payload = {};
  if (!sourceObj || typeof sourceObj !== "object") return payload;

  const stringFields = ["company", "role", "jobUrl", "location", "salary", "notes", "source"];
  for (const field of stringFields) {
    if (field in sourceObj && sourceObj[field] !== undefined && sourceObj[field] !== null) {
      payload[field] = String(sourceObj[field]).trim();
    }
  }

  if (typeof sourceObj.status === "string" && sourceObj.status.trim()) {
    payload.status = sourceObj.status.trim();
  } else if (mode === "create") {
    payload.status = "Applied";
  }

  const optionalNullableDates = ["interviewDate", "deadline"];
  for (const field of optionalNullableDates) {
    if (!(field in sourceObj)) continue;
    const raw = sourceObj[field];
    if (raw === "" || raw === null || raw === undefined) {
      if (mode === "update") {
        payload[field] = null;
      }
    } else {
      payload[field] = String(raw).trim();
    }
  }

  if ("appliedDate" in sourceObj) {
    const rawApplied = sourceObj.appliedDate;
    if (typeof rawApplied === "string" && rawApplied.trim()) {
      payload.appliedDate = rawApplied.trim();
    }
  }

  return payload;
}
