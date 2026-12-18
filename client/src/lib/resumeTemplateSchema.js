/**
 * Single fixed ATS-friendly resume template schema aligned with backend resume-builder-v1.
 *
 * Follows a single-column, black-on-white layout with text-selectable PDF export.
 * Never store or hardcode personal reference data in this schema.
 */

export const FIXED_RESUME_TEMPLATE_ID = "ats-single-column-v1";
export const ALLOWED_TEMPLATE_IDS = [FIXED_RESUME_TEMPLATE_ID];
export const RESUME_SCHEMA_VERSION = "resume-builder-v1";
export const MAX_RESUME_PAYLOAD_BYTES = 256 * 1024;

export const PAGE_SIZE_OPTIONS = ["A4", "LETTER"];
export const FONT_FAMILY_OPTIONS = ["helvetica"];
export const MARGIN_PRESET_OPTIONS = ["compact", "normal", "spacious"];
export const ACCENT_COLOR_OPTIONS = ["#000000"];

export const TEMPLATE_SETTING_LIMITS = {
  fontSize: { min: 9.5, max: 12, default: 10.5, step: 0.5 },
  lineSpacing: { min: 1.0, max: 1.6, default: 1.25, step: 0.05 },
  sectionSpacing: { min: 6, max: 24, default: 12, step: 1 },
};

export const FORMATTING_PRESETS = {
  compact: {
    key: "compact",
    label: "Compact",
    description: "Fits more content with tighter lines and margins",
    settings: {
      fontSize: 9.5,
      lineSpacing: 1.1,
      sectionSpacing: 6,
      marginPreset: "compact",
    },
  },
  balanced: {
    key: "balanced",
    label: "Balanced",
    description: "Standard ATS spacing and readability",
    settings: {
      fontSize: 10.5,
      lineSpacing: 1.25,
      sectionSpacing: 12,
      marginPreset: "normal",
    },
  },
  spacious: {
    key: "spacious",
    label: "Spacious",
    description: "Extra breathing room between sections",
    settings: {
      fontSize: 11.5,
      lineSpacing: 1.4,
      sectionSpacing: 18,
      marginPreset: "spacious",
    },
  },
};

export function roundTemplateMetric(value, decimals = 2) {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  return Number(value.toFixed(decimals));
}

export function detectFormattingPreset(settings = {}) {
  const s = settings || {};
  for (const preset of Object.values(FORMATTING_PRESETS)) {
    const p = preset.settings;
    if (
      s.fontSize === p.fontSize &&
      s.lineSpacing === p.lineSpacing &&
      s.sectionSpacing === p.sectionSpacing &&
      s.marginPreset === p.marginPreset
    ) {
      return preset.key;
    }
  }
  return "custom";
}

export function applyFormattingPreset(currentSettings = {}, presetKey) {
  const preset = FORMATTING_PRESETS[presetKey];
  const base = { ...createDefaultTemplateSettings(), ...(currentSettings || {}) };
  if (!preset) return base;
  return {
    ...base,
    fontSize: preset.settings.fontSize,
    lineSpacing: preset.settings.lineSpacing,
    sectionSpacing: preset.settings.sectionSpacing,
    marginPreset: preset.settings.marginPreset,
  };
}

export const BUILT_IN_SECTION_KEYS = [
  "summary",
  "education",
  "technicalSkills",
  "experience",
  "projects",
  "certifications",
  "achievements",
  "languages",
];

export const RESERVED_SECTION_KEYS = new Set([
  ...BUILT_IN_SECTION_KEYS.map((k) => k.toLowerCase()),
  "header",
  "personalinfo",
  "personal_info",
  "customsections",
  "custom_sections",
  "sectionmeta",
  "templatesettings",
]);

export const DEFAULT_SECTION_TITLES = {
  personalInfo: "Personal Information",
  summary: "Professional Summary",
  education: "Education",
  technicalSkills: "Technical Skills",
  experience: "Experience",
  projects: "Projects",
  certifications: "Certifications",
  achievements: "Achievements",
  languages: "Languages",
};

export const EMPLOYMENT_TYPE_OPTIONS = [
  "",
  "Full-time",
  "Part-time",
  "Internship",
  "Freelance",
  "Contract",
  "Research",
];

export const RESUME_LIMITS = {
  title: 120,
  summary: 3000,
  customTitle: 60,
  personalInfo: {
    fullName: 100,
    professionalTitle: 120,
    email: 160,
    phone: 40,
    location: 120,
    url: 300,
    additionalLinks: 5,
    linkLabel: 60,
  },
  education: {
    maxEntries: 15,
    institution: 160,
    degree: 120,
    fieldOfStudy: 120,
    location: 120,
    academicScore: 40,
    description: 1000,
    date: 24,
  },
  technicalSkills: {
    maxGroups: 15,
    category: 60,
    maxItems: 30,
    item: 60,
  },
  experience: {
    maxEntries: 25,
    organization: 160,
    role: 120,
    location: 120,
    date: 24,
    maxBullets: 12,
    bullet: 500,
  },
  projects: {
    maxEntries: 25,
    projectName: 160,
    maxTechnologies: 20,
    technology: 60,
    date: 24,
    url: 300,
    maxBullets: 12,
    bullet: 500,
  },
  certifications: {
    maxEntries: 25,
    certificationName: 160,
    issuer: 120,
    date: 24,
    credentialId: 100,
    credentialUrl: 300,
  },
  achievements: {
    maxEntries: 30,
    text: 400,
  },
  languages: {
    maxEntries: 20,
    name: 60,
    proficiency: 60,
  },
  customSections: {
    maxSections: 5,
    title: 80,
    maxItems: 15,
    heading: 160,
    subheading: 160,
    dateLabel: 40,
    description: 1000,
    maxBullets: 8,
    bullet: 500,
  },
};

export const FIXED_RESUME_TEMPLATE_META = {
  id: FIXED_RESUME_TEMPLATE_ID,
  name: "Standard ATS Single-Column",
  layout: "single-column",
  colorMode: "monochrome",
  exportFormat: "text-selectable-pdf",
  sections: [...BUILT_IN_SECTION_KEYS],
};

/**
 * Generates stable application-level entry IDs matching backend /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.
 */
export function createEntryId(prefix = "ent") {
  const safePrefix = String(prefix || "ent").replace(/[^A-Za-z0-9_-]/g, "") || "ent";
  let token;
  if (typeof globalThis.crypto?.randomUUID === "function") {
    token = globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  } else {
    token = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
  return `${safePrefix}_${token}`.slice(0, 64);
}

export function createDefaultTemplateSettings() {
  return {
    pageSize: "A4",
    fontFamily: "helvetica",
    fontSize: TEMPLATE_SETTING_LIMITS.fontSize.default,
    lineSpacing: TEMPLATE_SETTING_LIMITS.lineSpacing.default,
    sectionSpacing: TEMPLATE_SETTING_LIMITS.sectionSpacing.default,
    marginPreset: "normal",
    accentColor: "#000000",
  };
}

export function createEmptyResumeDraft() {
  return {
    title: "Untitled Resume",
    templateId: FIXED_RESUME_TEMPLATE_ID,
    schemaVersion: RESUME_SCHEMA_VERSION,
    revision: 1,
    personalInfo: {
      fullName: "",
      professionalTitle: "",
      email: "",
      phone: "",
      location: "",
      linkedin: "",
      github: "",
      portfolio: "",
      additionalLinks: [],
    },
    summary: "",
    education: [],
    technicalSkills: [],
    experience: [],
    projects: [],
    certifications: [],
    achievements: [],
    languages: [],
    customSections: [],
    sectionMeta: {
      order: [...BUILT_IN_SECTION_KEYS],
      hiddenSections: [],
      customTitles: {},
    },
    templateSettings: createDefaultTemplateSettings(),
  };
}
