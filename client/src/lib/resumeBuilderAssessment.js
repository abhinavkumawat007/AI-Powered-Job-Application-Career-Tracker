import api from "../services/api.js";
import {
  normalizeJobMatchResponse,
  normalizeResumeAnalysisResponse,
} from "./assessmentAdapters.js";
import { buildResumePreviewModel } from "./resumePreviewModel.js";
import { toDisplayText, toStringList } from "./safeRender.js";

export const MAX_PDF_UPLOAD_BYTES = 5 * 1024 * 1024;
export const CLIENT_PDF_GENERATION_LABEL =
  "Client-side PDF Export (stays in your browser)";

// Compact, dependency-free, synchronous SHA-256 implementation so canonical
// fingerprints are deterministic across Node.js tests and non-HTTPS localhost origins.
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(inputStr) {
  const bytes = new TextEncoder().encode(String(inputStr ?? ""));
  const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000);
  const bitLenLo = (bytes.length * 8) >>> 0;

  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (v, n) => (v >>> n) | (v << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h)
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

export function canonicalJsonStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(",")}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(value[k])}`)
    .join(",")}}`;
}

/**
 * Computes a collision-resistant SHA-256 fingerprint solely over the rendered
 * PDF view model and exported PDF metadata (`info.Title`).
 *
 * Persistence fields (`_id`, `revision`, `updatedAt`, `dirty`), UI state
 * (`viewMode`, `zoom`, `activeSection`), client-only `bulletKeys`, and content
 * inside currently hidden sections do NOT alter the fingerprint.
 */
export function computeAssessmentDraftFingerprint(draft) {
  if (!draft || typeof draft !== "object") return "";

  const model = buildResumePreviewModel(draft);
  const safeTitle =
    typeof draft.title === "string" && draft.title.trim()
      ? draft.title.trim()
      : model.header?.fullName || "Resume";

  const canonicalRendered = {
    schema: "assessment-fingerprint-v1",
    pdfTitle: safeTitle,
    isEmptyDraft: model.isEmptyDraft,
    header: model.header,
    sections: model.sections,
    settings: {
      pageSize: model.settings.pageSize,
      fontFamily: model.settings.fontFamily,
      fontSizePt: model.settings.fontSizePt,
      lineSpacing: model.settings.lineSpacing,
      sectionSpacingPt: model.settings.sectionSpacingPt,
      marginPreset: model.settings.marginPreset,
      accentColor: model.settings.accentColor,
    },
  };

  return `pdf_${sha256Hex(canonicalJsonStringify(canonicalRendered))}`;
}

export function computeJobDescriptionFingerprint(jobDescription) {
  const normalized = String(jobDescription ?? "").trim();
  if (!normalized) return "";
  return `jd_${sha256Hex(normalized)}`;
}

export function getLocalDateKey(now = new Date()) {
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Computes whether a deterministic assessment record is still current against
 * the current rendered draft fingerprint, optional JD fingerprint, and calendar day.
 */
export function getAssessmentFreshness(
  record,
  currentDraftFingerprint,
  { currentDateKey = getLocalDateKey(), currentJdFingerprint = null } = {}
) {
  if (!record || !record.draftFingerprint) {
    return {
      isOutdated: false,
      reasons: [],
      reasonText: "",
    };
  }

  const reasons = [];
  if (record.draftFingerprint !== currentDraftFingerprint) {
    reasons.push("draft_changed");
  }
  if (
    currentJdFingerprint !== null &&
    record.jdFingerprint &&
    record.jdFingerprint !== currentJdFingerprint
  ) {
    reasons.push("jd_changed");
  }
  if (record.analyzedDateKey && record.analyzedDateKey !== currentDateKey) {
    reasons.push("date_changed");
  }

  const messages = [];
  if (reasons.includes("draft_changed")) {
    messages.push("resume content or formatting changed since analysis");
  }
  if (reasons.includes("jd_changed")) {
    messages.push("job description changed since Job Match ran");
  }
  if (reasons.includes("date_changed")) {
    messages.push("calendar date rolled over since assessment");
  }

  return {
    isOutdated: reasons.length > 0,
    reasons,
    reasonText:
      messages.length > 0
        ? `Outdated — ${messages.join("; ")}.`
        : "Up to date with current resume snapshot",
  };
}

/**
 * Bounded 1-entry in-memory PDF byte cache keyed strictly by
 * (sessionEpoch, resumeId, draftFingerprint).
 * Prevents stale async PDF renders from overwriting a newer snapshot or session.
 */
export function createPdfByteCache() {
  let entry = null;

  return {
    get({ sessionEpoch, resumeId, draftFingerprint }) {
      if (!entry) return null;
      if (
        entry.sessionEpoch !== sessionEpoch ||
        (entry.resumeId || null) !== (resumeId || null) ||
        entry.draftFingerprint !== draftFingerprint
      ) {
        return null;
      }
      return entry;
    },
    set(nextEntry, isStillValid = () => true) {
      if (typeof isStillValid === "function" && !isStillValid()) {
        return false;
      }
      if (
        !nextEntry ||
        !(nextEntry.bytes instanceof Uint8Array) ||
        !nextEntry.draftFingerprint
      ) {
        return false;
      }
      entry = {
        sessionEpoch: nextEntry.sessionEpoch,
        resumeId: nextEntry.resumeId || null,
        draftFingerprint: nextEntry.draftFingerprint,
        bytes: nextEntry.bytes,
        byteLength: nextEntry.bytes.byteLength,
        pageCount: nextEntry.pageCount || 1,
      };
      return true;
    },
    clear() {
      entry = null;
    },
    hasEntry() {
      return Boolean(entry);
    },
  };
}

/**
 * Generates or reuses exact PDF bytes for the given immutable draft snapshot without
 * triggering a browser download or writing to persistent storage.
 */
export async function getOrBuildAssessmentPdf({
  draftSnapshot,
  draftFingerprint,
  resumeId,
  sessionEpoch,
  cache,
  isStillValid = () => true,
  generatePdfBytesFn = null,
}) {
  const cached = cache?.get({ sessionEpoch, resumeId, draftFingerprint });
  if (cached) {
    return {
      bytes: cached.bytes,
      byteLength: cached.byteLength,
      pageCount: cached.pageCount,
      reusedPdfBytes: true,
    };
  }

  const pdfGenerator =
    typeof generatePdfBytesFn === "function"
      ? generatePdfBytesFn
      : (await import("./resumePdfExport.js")).generateResumePdfBytes;

  const generated = await pdfGenerator(draftSnapshot, {
    checkCancelled: () => !isStillValid(),
  });

  if (!isStillValid()) {
    const cancelErr = new Error("Assessment cancelled after draft or session change.");
    cancelErr.code = "EXPORT_CANCELLED";
    throw cancelErr;
  }

  if (generated.bytes.byteLength > MAX_PDF_UPLOAD_BYTES) {
    const sizeErr = new Error(
      "Generated resume PDF exceeds the 5 MB backend upload limit. Shorten or split content before analyzing."
    );
    sizeErr.code = "PDF_TOO_LARGE";
    throw sizeErr;
  }

  cache?.set(
    {
      sessionEpoch,
      resumeId,
      draftFingerprint,
      bytes: generated.bytes,
      pageCount: generated.pageCount,
    },
    isStillValid
  );

  return {
    bytes: generated.bytes,
    byteLength: generated.bytes.byteLength,
    pageCount: generated.pageCount,
    reusedPdfBytes: false,
  };
}

function getVisibleSectionSet(draft) {
  const order = Array.isArray(draft?.sectionMeta?.order)
    ? draft.sectionMeta.order
    : [];
  const hidden = new Set(
    Array.isArray(draft?.sectionMeta?.hiddenSections)
      ? draft.sectionMeta.hiddenSections
      : []
  );
  const visible = new Set(["personalInfo"]);
  for (const key of order) {
    if (!hidden.has(key)) visible.add(key);
  }
  return visible;
}

/**
 * Conservatively maps supported criterion identifiers to visible editable sections.
 * Never exposes or links to hidden sections, never guesses uncertain mappings,
 * and never implies formatting changes automatically fix text parsing failures.
 */
export function getRecommendationTargets(criterionId, recommendationText = "", draft = null) {
  const id = String(criterionId || "").trim();
  const visible = getVisibleSectionSet(draft);
  const targets = [];

  const pushSection = (sectionKey, label) => {
    if (!visible.has(sectionKey)) return;
    if (!targets.some((t) => t.type === "section" && t.sectionKey === sectionKey)) {
      targets.push({ type: "section", sectionKey, label });
    }
  };

  if (id === "cnt_email" || id === "cnt_phone" || id === "cnt_profile_links") {
    pushSection("personalInfo", "Edit Personal Info");
    return targets;
  }

  if (id === "skl_dedicated_inventory") {
    pushSection("technicalSkills", "Edit Technical Skills");
    return targets;
  }

  if (id === "edu_academic_foundation" || id === "edu_degree_pathway") {
    pushSection("education", "Edit Education");
    return targets;
  }

  if (id === "edu_certifications_training" || id === "edu_cert_requirements") {
    pushSection("certifications", "Edit Certifications");
    return targets;
  }

  if (
    id === "exp_purpose_scope" ||
    id === "exp_responsibilities" ||
    id === "exp_methods_tools" ||
    id === "exp_technical_depth" ||
    id === "exp_relevance_alignment" ||
    id === "exp_duration_sufficiency"
  ) {
    const hasExp = Array.isArray(draft?.experience) && draft.experience.length > 0;
    const hasProj = Array.isArray(draft?.projects) && draft.projects.length > 0;
    if (hasExp || !hasProj) pushSection("experience", "Edit Experience");
    if (hasProj || !hasExp) pushSection("projects", "Edit Projects");
    return targets;
  }

  if (id === "skl_practical_context" || id === "skl_section_alignment") {
    pushSection("projects", "Edit Projects");
    pushSection("experience", "Edit Experience");
    if (id === "skl_section_alignment") {
      pushSection("technicalSkills", "Edit Technical Skills");
    }
    return targets;
  }

  if (id === "ach_concrete_outcomes" || id === "ach_impact_evidence_depth") {
    if (Array.isArray(draft?.experience) && draft.experience.length > 0) {
      pushSection("experience", "Edit Experience");
    }
    if (Array.isArray(draft?.projects) && draft.projects.length > 0) {
      pushSection("projects", "Edit Projects");
    }
    if (Array.isArray(draft?.achievements) && draft.achievements.length > 0) {
      pushSection("achievements", "Edit Achievements");
    }
    return targets;
  }

  if (id === "cmp_core_sections") {
    if (
      visible.has("summary") &&
      (!draft?.summary?.trim() || /\bsummary\b/i.test(String(recommendationText || "")))
    ) {
      pushSection("summary", "Edit Summary");
    }
    return targets;
  }

  if (
    (id === "lay_visual_alignment" || id === "fs_page_processing") &&
    /\b(?:margin|spacing|overflow|boundary)\b/i.test(String(recommendationText || ""))
  ) {
    targets.push({ type: "design", label: "Review Design Settings" });
    return targets;
  }

  return targets;
}

export async function analyzeBuilderResumePdf({
  pdfBytes,
  reusedPdfBytes = false,
  signal,
  postFn = api.post.bind(api),
}) {
  const formData = new FormData();
  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  formData.append("resume", blob, "resume-draft.pdf");

  try {
    const response = await postFn("/api/resume/analyze?mode=deterministic", formData, {
      signal,
    });
    const normalized = normalizeResumeAnalysisResponse(response?.data?.analysis);
    if (!normalized) {
      throw new Error("Received an unexpected assessment response from the server.");
    }
    return {
      ok: true,
      reusedPdfBytes,
      deterministic: normalized,
      partialDiagnostics: false,
    };
  } catch (err) {
    const errData = err?.response?.data;
    if (errData && (errData.atsCompatibility || errData.resumeQuality)) {
      const partialDet = normalizeResumeAnalysisResponse({
        atsCompatibility: errData.atsCompatibility,
        resumeQuality: errData.resumeQuality,
        skills: [],
      });
      return {
        ok: false,
        reusedPdfBytes,
        deterministic: partialDet,
        partialDiagnostics: true,
        errorMessage:
          errData.message || err.message || "Could not assess generated PDF.",
      };
    }
    throw err;
  }
}

export async function requestBuilderResumeFeedback({
  analyzedDeterministic,
  signal,
  postFn = api.post.bind(api),
}) {
  if (!analyzedDeterministic?.resumeContext) {
    throw new Error("Extracted resume context is unavailable for this assessment.");
  }

  const response = await postFn(
    "/api/resume/feedback",
    {
      resumeText: analyzedDeterministic.resumeContext,
      skills: analyzedDeterministic.skills || [],
      profileTrack: analyzedDeterministic.profileTrack || "general",
      structuredFactsToken: analyzedDeterministic.structuredFactsToken || null,
    },
    { signal }
  );

  const rawFb = response?.data?.feedback;
  if (!rawFb || typeof rawFb !== "object") {
    throw new Error("Invalid AI feedback response format.");
  }

  return {
    summary: toDisplayText(rawFb.summary),
    strengths: toStringList(rawFb.strengths),
    weaknesses: toStringList(rawFb.weaknesses),
    missingSkills: toStringList(rawFb.missingSkills),
    suggestions: toStringList(rawFb.suggestions),
    provider: toDisplayText(rawFb.provider, "AI"),
    isFallback: Boolean(rawFb.isFallback),
  };
}

export async function analyzeBuilderJobMatchPdf({
  pdfBytes,
  jobDescription,
  reusedPdfBytes = false,
  signal,
  postFn = api.post.bind(api),
}) {
  const cleanJd = String(jobDescription || "").trim();
  if (!cleanJd) {
    throw new Error("Enter a target job description before analyzing Job Match.");
  }

  const formData = new FormData();
  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  formData.append("resume", blob, "resume-draft.pdf");
  formData.append("jobDescription", cleanJd);

  try {
    const response = await postFn("/api/job-match/match?mode=deterministic", formData, {
      signal,
    });
    const normalized = normalizeJobMatchResponse(response?.data?.result);
    if (!normalized) {
      throw new Error("Received an unexpected Job Match response from the server.");
    }
    return {
      ok: true,
      reusedPdfBytes,
      deterministic: normalized,
      partialDiagnostics: false,
    };
  } catch (err) {
    const errData = err?.response?.data;
    if (errData && errData.jobMatchAssessment) {
      const partial = normalizeJobMatchResponse({
        jobMatchAssessment: errData.jobMatchAssessment,
      });
      return {
        ok: false,
        reusedPdfBytes,
        deterministic: partial,
        partialDiagnostics: true,
        errorMessage:
          errData.message || err.message || "Could not assess Job Match on generated PDF.",
      };
    }
    throw err;
  }
}

export async function requestBuilderJobMatchFeedback({
  analyzedJobMatch,
  analyzedJobDescription,
  signal,
  postFn = api.post.bind(api),
}) {
  if (!analyzedJobMatch?.resumeContext || !String(analyzedJobDescription || "").trim()) {
    throw new Error("Analyzed resume context and job description are required for AI insights.");
  }

  const assess = analyzedJobMatch.jobMatchAssessment;
  const sanitizedContext = assess
    ? {
        score: assess.score,
        assessmentCoverage: assess.assessmentCoverage,
        eligibility: assess.eligibility
          ? {
              status: assess.eligibility.status,
              mismatchReasons: assess.eligibility.mismatchReasons?.slice(0, 3),
              insufficientReasons: assess.eligibility.insufficientReasons?.slice(0, 3),
            }
          : null,
      }
    : null;

  const response = await postFn(
    "/api/job-match/feedback",
    {
      resumeText: analyzedJobMatch.resumeContext,
      jobDescription: String(analyzedJobDescription).trim(),
      requiredSkills: analyzedJobMatch.requiredSkills || [],
      preferredSkills: analyzedJobMatch.preferredSkills || [],
      matchedSkills: analyzedJobMatch.matchedSkills || [],
      missingSkills: analyzedJobMatch.missingSkills || [],
      missingTechnicalSkills: analyzedJobMatch.missingTechnicalSkills || [],
      missingSoftSkills: analyzedJobMatch.missingSoftSkills || [],
      missingPreferredSkills: analyzedJobMatch.missingPreferredSkills || [],
      jobMatchAssessment: sanitizedContext,
      structuredFactsToken: analyzedJobMatch.structuredFactsToken || null,
    },
    { signal }
  );

  const rawFb = response?.data?.feedback;
  if (!rawFb || typeof rawFb !== "object") {
    throw new Error("Invalid AI Job Match feedback response format.");
  }

  return {
    summary: toDisplayText(rawFb.summary),
    keywordGaps: toStringList(rawFb.keywordGaps),
    recommendations: toStringList(rawFb.recommendations),
    provider: toDisplayText(rawFb.provider, "AI"),
    isFallback: Boolean(rawFb.isFallback),
  };
}
