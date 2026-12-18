const RESUME_SCHEMA_VERSION = "resume-builder-v1";
const DEFAULT_TEMPLATE_ID = "ats-single-column-v1";

// Respect AGENTS.md Constraint #5: single fixed single-column black-on-white ATS template.
// Kept centralized in a registry for clean schema validation without adding template galleries.
const ALLOWED_TEMPLATE_IDS = Object.freeze([DEFAULT_TEMPLATE_ID]);

const TEMPLATE_REGISTRY = Object.freeze({
  [DEFAULT_TEMPLATE_ID]: Object.freeze({
    id: DEFAULT_TEMPLATE_ID,
    name: "Standard ATS Single-Column",
    layout: "single-column",
    colorMode: "monochrome",
    exportFormat: "text-selectable-pdf",
  }),
});

const BUILT_IN_SECTION_KEYS = Object.freeze([
  "summary",
  "education",
  "technicalSkills",
  "experience",
  "projects",
  "certifications",
  "achievements",
  "languages",
]);

const RESERVED_SECTION_KEY_SET = new Set([
  ...BUILT_IN_SECTION_KEYS.map((k) => k.toLowerCase()),
  "header",
  "personalinfo",
  "personal_info",
  "customsections",
  "custom_sections",
  "sectionmeta",
  "templatesettings",
]);

const PAGE_SIZE_OPTIONS = Object.freeze(["A4", "LETTER"]);
const FONT_FAMILY_OPTIONS = Object.freeze(["helvetica"]);
const MARGIN_PRESET_OPTIONS = Object.freeze(["compact", "normal", "spacious"]);
const ACCENT_COLOR_OPTIONS = Object.freeze(["#000000"]);
const EMPLOYMENT_TYPE_OPTIONS = Object.freeze([
  "",
  "Full-time",
  "Part-time",
  "Internship",
  "Freelance",
  "Contract",
  "Research",
]);

const TEMPLATE_SETTING_LIMITS = Object.freeze({
  fontSize: Object.freeze({ min: 9.5, max: 12, default: 10.5 }),
  lineSpacing: Object.freeze({ min: 1.0, max: 1.6, default: 1.25 }),
  sectionSpacing: Object.freeze({ min: 6, max: 24, default: 12 }),
});

const createDefaultTemplateSettings = () => ({
  pageSize: "A4",
  fontFamily: "helvetica",
  fontSize: TEMPLATE_SETTING_LIMITS.fontSize.default,
  lineSpacing: TEMPLATE_SETTING_LIMITS.lineSpacing.default,
  sectionSpacing: TEMPLATE_SETTING_LIMITS.sectionSpacing.default,
  marginPreset: "normal",
  accentColor: "#000000",
});

const createDefaultSectionMeta = () => ({
  order: [...BUILT_IN_SECTION_KEYS],
  hiddenSections: [],
  customTitles: {},
});

const createDefaultPersonalInfo = () => ({
  fullName: "",
  professionalTitle: "",
  email: "",
  phone: "",
  location: "",
  linkedin: "",
  github: "",
  portfolio: "",
  additionalLinks: [],
});

module.exports = {
  RESUME_SCHEMA_VERSION,
  DEFAULT_TEMPLATE_ID,
  ALLOWED_TEMPLATE_IDS,
  TEMPLATE_REGISTRY,
  BUILT_IN_SECTION_KEYS,
  RESERVED_SECTION_KEY_SET,
  PAGE_SIZE_OPTIONS,
  FONT_FAMILY_OPTIONS,
  MARGIN_PRESET_OPTIONS,
  ACCENT_COLOR_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  TEMPLATE_SETTING_LIMITS,
  createDefaultTemplateSettings,
  createDefaultSectionMeta,
  createDefaultPersonalInfo,
};
