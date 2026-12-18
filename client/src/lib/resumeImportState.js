import {
  canonicalJsonStringify,
  sha256Hex,
} from "./resumeBuilderAssessment.js";
import { validateResumeDraft } from "./resumeBuilderValidation.js";
import {
  classifyUnsupportedCodePoint,
  getRenderingLimitationForCodePoint,
} from "./resumePdfFonts.js";
import {
  createDefaultTemplateSettings,
  createEmptyResumeDraft,
  createEntryId,
  DEFAULT_SECTION_TITLES,
  FIXED_RESUME_TEMPLATE_ID,
} from "./resumeTemplateSchema.js";

export const MAX_IMPORT_PDF_BYTES = 5 * 1024 * 1024;

export function validateImportPdfFile(file) {
  if (!file || typeof file !== "object") {
    return { valid: false, message: "Select a PDF file to import." };
  }
  const name = String(file.name || "").trim();
  const type = String(file.type || "").toLowerCase();
  const size = Number(file.size ?? 0);

  if (size <= 0) {
    return { valid: false, message: "The selected PDF file is empty." };
  }
  if (size > MAX_IMPORT_PDF_BYTES) {
    return {
      valid: false,
      message: "File exceeds the 5 MB PDF upload limit.",
    };
  }
  const hasPdfExt = /\.pdf$/i.test(name);
  const hasPdfMime = type === "application/pdf";
  if (!hasPdfMime && !hasPdfExt) {
    return {
      valid: false,
      message: "Only text-based PDF files (.pdf) are supported. DOCX and images are not supported.",
    };
  }
  if (type && type !== "application/pdf" && type !== "application/x-pdf") {
    return {
      valid: false,
      message: "Unsupported file type. Upload a valid PDF document (.pdf).",
    };
  }
  return { valid: true, message: "" };
}

function scanStringForPdfWarnings(text, location, out) {
  if (typeof text !== "string" || !text) return;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    const lim = getRenderingLimitationForCodePoint(cp);
    if (lim) {
      out.push({
        char: ch,
        location,
        script: lim.label,
        reason: lim.reason,
      });
      if (out.length >= 12) return;
      continue;
    }
    // Check CJK / Emoji / unsupported non-Latin script categories conservatively
    if (
      (cp >= 0x4e00 && cp <= 0x9fff) ||
      (cp >= 0x3400 && cp <= 0x4dbf) ||
      (cp >= 0x3040 && cp <= 0x30ff) ||
      (cp >= 0xac00 && cp <= 0xd7af) ||
      (cp >= 0x1f000 && cp <= 0x1faff) ||
      cp === 0x200d
    ) {
      out.push({
        char: ch,
        location,
        script: classifyUnsupportedCodePoint(cp),
        reason: "May require replacement before exporting a PDF with Liberation Sans.",
      });
      if (out.length >= 12) return;
    }
  }
}

/**
 * Checks reviewed draft text for known Phase 2.5 PDF rendering/script warnings.
 * Non-blocking: unsupported scripts warn cleanly during review without blocking MongoDB save.
 */
export function buildImportExportWarnings(draft) {
  if (!draft || typeof draft !== "object") return [];
  const warnings = [];
  const walk = (val, path) => {
    if (warnings.length >= 12) return;
    if (typeof val === "string") {
      scanStringForPdfWarnings(val, path, warnings);
    } else if (Array.isArray(val)) {
      val.forEach((v, i) => walk(v, `${path}[${i}]`));
    } else if (val && typeof val === "object") {
      for (const [k, v] of Object.entries(val)) {
        if (k === "id" || k === "templateId" || k === "sectionMeta" || k === "templateSettings") {
          continue;
        }
        walk(v, path ? `${path}.${k}` : k);
      }
    }
  };
  walk(draft, "");
  return warnings;
}

export function normalizeImportedDraftForReview(proposedDraft) {
  const src = proposedDraft && typeof proposedDraft === "object" ? proposedDraft : {};
  const base = createEmptyResumeDraft();
  return {
    title: typeof src.title === "string" ? src.title : "Imported Resume",
    templateId: FIXED_RESUME_TEMPLATE_ID,
    personalInfo: {
      ...base.personalInfo,
      ...(src.personalInfo || {}),
      additionalLinks: Array.isArray(src.personalInfo?.additionalLinks)
        ? src.personalInfo.additionalLinks
        : [],
    },
    summary: typeof src.summary === "string" ? src.summary : "",
    education: Array.isArray(src.education) ? src.education : [],
    technicalSkills: Array.isArray(src.technicalSkills) ? src.technicalSkills : [],
    experience: Array.isArray(src.experience) ? src.experience : [],
    projects: Array.isArray(src.projects) ? src.projects : [],
    certifications: Array.isArray(src.certifications) ? src.certifications : [],
    achievements: Array.isArray(src.achievements) ? src.achievements : [],
    languages: Array.isArray(src.languages) ? src.languages : [],
    customSections: Array.isArray(src.customSections) ? src.customSections : [],
    sectionMeta: {
      order: Array.isArray(src.sectionMeta?.order)
        ? src.sectionMeta.order
        : base.sectionMeta.order,
      hiddenSections: Array.isArray(src.sectionMeta?.hiddenSections)
        ? src.sectionMeta.hiddenSections
        : [],
      customTitles:
        src.sectionMeta?.customTitles && typeof src.sectionMeta.customTitles === "object"
          ? src.sectionMeta.customTitles
          : {},
    },
    templateSettings: {
      ...createDefaultTemplateSettings(),
      ...(src.templateSettings || {}),
    },
  };
}

/**
 * Assigns an unmapped block safely into a user-chosen resume field without inventing facts.
 */
export function assignUnmappedBlockToDraft(draft, blockText, targetKey) {
  const clean = String(blockText || "").trim();
  if (!clean || !draft) return draft;
  const next = structuredClone(draft);

  if (targetKey === "summary") {
    next.summary = next.summary?.trim() ? `${next.summary.trim()}\n${clean}` : clean;
    return next;
  }

  if (targetKey === "achievements") {
    next.achievements = [
      ...(next.achievements || []),
      { id: createEntryId("ach"), text: clean },
    ];
    return next;
  }

  if (targetKey === "technicalSkills") {
    const items = clean
      .split(/[,;|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length > 0) {
      if (next.technicalSkills?.length > 0) {
        const first = { ...next.technicalSkills[0] };
        first.items = [...(first.items || []), ...items];
        next.technicalSkills = [first, ...next.technicalSkills.slice(1)];
      } else {
        next.technicalSkills = [
          { id: createEntryId("skl"), category: "Imported Skills", items },
        ];
      }
    }
    return next;
  }

  if (targetKey === "experience") {
    if (next.experience?.length > 0) {
      const target = { ...next.experience[0] };
      target.bullets = [...(target.bullets || []), clean];
      next.experience = [target, ...next.experience.slice(1)];
    } else {
      next.experience = [
        {
          id: createEntryId("exp"),
          organization: "",
          role: "",
          employmentType: "",
          location: "",
          startDate: "",
          endDate: "",
          currentlyWorking: false,
          bullets: [clean],
        },
      ];
    }
    return next;
  }

  if (targetKey === "projects") {
    if (next.projects?.length > 0) {
      const target = { ...next.projects[0] };
      target.bullets = [...(target.bullets || []), clean];
      next.projects = [target, ...next.projects.slice(1)];
    } else {
      next.projects = [
        {
          id: createEntryId("prj"),
          projectName: "",
          technologies: [],
          startDate: "",
          endDate: "",
          repositoryUrl: "",
          liveUrl: "",
          bullets: [clean],
        },
      ];
    }
    return next;
  }

  if (targetKey === "customSections") {
    const list = Array.isArray(next.customSections) ? [...next.customSections] : [];
    if (list.length > 0) {
      const sec = { ...list[0] };
      const items = Array.isArray(sec.items) ? [...sec.items] : [];
      if (items.length > 0) {
        items[0] = {
          ...items[0],
          bullets: [...(items[0].bullets || []), clean],
        };
      } else {
        items.push({
          id: createEntryId("cit"),
          heading: "Additional Note",
          subheading: "",
          dateLabel: "",
          description: clean,
          bullets: [],
        });
      }
      sec.items = items;
      list[0] = sec;
      next.customSections = list;
    } else {
      const secId = createEntryId("sec");
      next.customSections = [
        {
          id: secId,
          title: "Additional Information",
          items: [
            {
              id: createEntryId("cit"),
              heading: clean.slice(0, 120),
              subheading: "",
              dateLabel: "",
              description: clean.length > 120 ? clean : "",
              bullets: [],
            },
          ],
        },
      ];
      next.sectionMeta = {
        ...next.sectionMeta,
        order: [...(next.sectionMeta?.order || []), secId],
      };
    }
    return next;
  }

  return next;
}

export function buildCleanCreatePayloadFromReview(draft) {
  const clean = normalizeImportedDraftForReview(draft);
  return {
    title: clean.title?.trim() || "Imported Resume",
    templateId: FIXED_RESUME_TEMPLATE_ID,
    personalInfo: clean.personalInfo,
    summary: clean.summary,
    education: clean.education,
    technicalSkills: clean.technicalSkills,
    experience: clean.experience,
    projects: clean.projects,
    certifications: clean.certifications,
    achievements: clean.achievements,
    languages: clean.languages,
    customSections: clean.customSections,
    sectionMeta: clean.sectionMeta,
    templateSettings: clean.templateSettings,
  };
}

/**
 * Generates or reuses a per-operation Idempotency-Key strictly for an identical
 * confirmed payload; any edit to the reviewed draft mints a fresh key.
 */
export function resolveImportIdempotencyKey(payload, previousTracker = null) {
  const payloadHash = sha256Hex(canonicalJsonStringify(payload));
  if (
    previousTracker &&
    previousTracker.payloadHash === payloadHash &&
    previousTracker.key
  ) {
    return { key: previousTracker.key, payloadHash, reused: true };
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const key = `imp_${Date.now().toString(36)}_${rand}`;
  return { key, payloadHash, reused: false };
}

export function evaluateImportReadiness({
  reviewedDraft,
  diagnostics,
  blockStates = {},
  partialAcknowledged = false,
  unmappedAcknowledged = false,
}) {
  const payload = buildCleanCreatePayloadFromReview(reviewedDraft);
  const validation = validateResumeDraft(payload);
  const exportWarnings = buildImportExportWarnings(payload);

  const rawUnmapped = Array.isArray(diagnostics?.unmappedBlocks)
    ? diagnostics.unmappedBlocks
    : [];
  const unresolvedUnmapped = rawUnmapped.filter(
    (b) => (blockStates[b.id] || "pending") === "pending"
  );

  const isPartial = diagnostics?.extractionStatus === "partial";
  const needsPartialAck = isPartial && !partialAcknowledged;
  const needsUnmappedAck = unresolvedUnmapped.length > 0 && !unmappedAcknowledged;

  return {
    payload,
    validation,
    exportWarnings,
    unresolvedUnmapped,
    isPartial,
    needsPartialAck,
    needsUnmappedAck,
    canCreate:
      validation.valid && !needsPartialAck && !needsUnmappedAck,
  };
}

export const REVIEW_SECTION_TABS = [
  { key: "personalInfo", label: "Personal Info" },
  { key: "summary", label: DEFAULT_SECTION_TITLES.summary },
  { key: "education", label: DEFAULT_SECTION_TITLES.education },
  { key: "technicalSkills", label: DEFAULT_SECTION_TITLES.technicalSkills },
  { key: "experience", label: DEFAULT_SECTION_TITLES.experience },
  { key: "projects", label: DEFAULT_SECTION_TITLES.projects },
  { key: "certifications", label: DEFAULT_SECTION_TITLES.certifications },
  { key: "achievements", label: DEFAULT_SECTION_TITLES.achievements },
  { key: "languages", label: DEFAULT_SECTION_TITLES.languages },
  { key: "customSections", label: "Custom Sections" },
];
