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
    fontSize: 10.5,
    lineSpacing: 1.25,
    sectionSpacing: 12,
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
