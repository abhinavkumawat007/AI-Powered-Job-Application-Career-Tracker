const mongoose = require("mongoose");
const {
  RESUME_SCHEMA_VERSION,
  DEFAULT_TEMPLATE_ID,
  ALLOWED_TEMPLATE_IDS,
  PAGE_SIZE_OPTIONS,
  FONT_FAMILY_OPTIONS,
  MARGIN_PRESET_OPTIONS,
  ACCENT_COLOR_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  TEMPLATE_SETTING_LIMITS,
  createDefaultTemplateSettings,
  createDefaultSectionMeta,
  createDefaultPersonalInfo,
} = require("../config/resumeTemplateConfig");

const subSchemaOptions = { _id: false, strict: "throw" };

const additionalLinkSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    label: { type: String, default: "", trim: true, maxlength: 60 },
    url: { type: String, default: "", trim: true, maxlength: 300 },
  },
  subSchemaOptions
);

const personalInfoSchema = new mongoose.Schema(
  {
    fullName: { type: String, default: "", trim: true, maxlength: 100 },
    professionalTitle: { type: String, default: "", trim: true, maxlength: 120 },
    email: { type: String, default: "", trim: true, maxlength: 160 },
    phone: { type: String, default: "", trim: true, maxlength: 40 },
    location: { type: String, default: "", trim: true, maxlength: 120 },
    linkedin: { type: String, default: "", trim: true, maxlength: 300 },
    github: { type: String, default: "", trim: true, maxlength: 300 },
    portfolio: { type: String, default: "", trim: true, maxlength: 300 },
    additionalLinks: {
      type: [additionalLinkSchema],
      default: () => [],
    },
  },
  subSchemaOptions
);

const educationEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    institution: { type: String, default: "", trim: true, maxlength: 160 },
    degree: { type: String, default: "", trim: true, maxlength: 120 },
    fieldOfStudy: { type: String, default: "", trim: true, maxlength: 120 },
    location: { type: String, default: "", trim: true, maxlength: 120 },
    startDate: { type: String, default: "", trim: true, maxlength: 24 },
    endDate: { type: String, default: "", trim: true, maxlength: 24 },
    currentlyStudying: { type: Boolean, default: false },
    academicScore: { type: String, default: "", trim: true, maxlength: 40 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
  },
  subSchemaOptions
);

const skillGroupSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    category: { type: String, default: "", trim: true, maxlength: 60 },
    items: {
      type: [{ type: String, trim: true, maxlength: 60 }],
      default: () => [],
    },
  },
  subSchemaOptions
);

const experienceEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    organization: { type: String, default: "", trim: true, maxlength: 160 },
    role: { type: String, default: "", trim: true, maxlength: 120 },
    employmentType: {
      type: String,
      enum: EMPLOYMENT_TYPE_OPTIONS,
      default: "",
    },
    location: { type: String, default: "", trim: true, maxlength: 120 },
    startDate: { type: String, default: "", trim: true, maxlength: 24 },
    endDate: { type: String, default: "", trim: true, maxlength: 24 },
    currentlyWorking: { type: Boolean, default: false },
    bullets: {
      type: [{ type: String, trim: true, maxlength: 500 }],
      default: () => [],
    },
  },
  subSchemaOptions
);

const projectEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    projectName: { type: String, default: "", trim: true, maxlength: 160 },
    technologies: {
      type: [{ type: String, trim: true, maxlength: 60 }],
      default: () => [],
    },
    startDate: { type: String, default: "", trim: true, maxlength: 24 },
    endDate: { type: String, default: "", trim: true, maxlength: 24 },
    repositoryUrl: { type: String, default: "", trim: true, maxlength: 300 },
    liveUrl: { type: String, default: "", trim: true, maxlength: 300 },
    bullets: {
      type: [{ type: String, trim: true, maxlength: 500 }],
      default: () => [],
    },
  },
  subSchemaOptions
);

const certificationEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    certificationName: { type: String, default: "", trim: true, maxlength: 160 },
    issuer: { type: String, default: "", trim: true, maxlength: 120 },
    issueDate: { type: String, default: "", trim: true, maxlength: 24 },
    expirationDate: { type: String, default: "", trim: true, maxlength: 24 },
    credentialId: { type: String, default: "", trim: true, maxlength: 100 },
    credentialUrl: { type: String, default: "", trim: true, maxlength: 300 },
  },
  subSchemaOptions
);

const achievementEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    text: { type: String, default: "", trim: true, maxlength: 400 },
  },
  subSchemaOptions
);

const languageEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    name: { type: String, default: "", trim: true, maxlength: 60 },
    proficiency: { type: String, default: "", trim: true, maxlength: 60 },
  },
  subSchemaOptions
);

const customSectionItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    heading: { type: String, default: "", trim: true, maxlength: 160 },
    subheading: { type: String, default: "", trim: true, maxlength: 160 },
    dateLabel: { type: String, default: "", trim: true, maxlength: 40 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
    bullets: {
      type: [{ type: String, trim: true, maxlength: 500 }],
      default: () => [],
    },
  },
  subSchemaOptions
);

const customSectionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    title: { type: String, default: "", trim: true, maxlength: 80 },
    items: {
      type: [customSectionItemSchema],
      default: () => [],
    },
  },
  subSchemaOptions
);

const sectionMetaSchema = new mongoose.Schema(
  {
    order: {
      type: [{ type: String, trim: true, maxlength: 64 }],
      default: () => createDefaultSectionMeta().order,
    },
    hiddenSections: {
      type: [{ type: String, trim: true, maxlength: 64 }],
      default: () => [],
    },
    customTitles: {
      type: Map,
      of: { type: String, trim: true, maxlength: 60 },
      default: () => ({}),
    },
  },
  subSchemaOptions
);

const templateSettingsSchema = new mongoose.Schema(
  {
    pageSize: {
      type: String,
      enum: PAGE_SIZE_OPTIONS,
      default: "A4",
    },
    fontFamily: {
      type: String,
      enum: FONT_FAMILY_OPTIONS,
      default: "helvetica",
    },
    fontSize: {
      type: Number,
      min: TEMPLATE_SETTING_LIMITS.fontSize.min,
      max: TEMPLATE_SETTING_LIMITS.fontSize.max,
      default: TEMPLATE_SETTING_LIMITS.fontSize.default,
    },
    lineSpacing: {
      type: Number,
      min: TEMPLATE_SETTING_LIMITS.lineSpacing.min,
      max: TEMPLATE_SETTING_LIMITS.lineSpacing.max,
      default: TEMPLATE_SETTING_LIMITS.lineSpacing.default,
    },
    sectionSpacing: {
      type: Number,
      min: TEMPLATE_SETTING_LIMITS.sectionSpacing.min,
      max: TEMPLATE_SETTING_LIMITS.sectionSpacing.max,
      default: TEMPLATE_SETTING_LIMITS.sectionSpacing.default,
    },
    marginPreset: {
      type: String,
      enum: MARGIN_PRESET_OPTIONS,
      default: "normal",
    },
    accentColor: {
      type: String,
      enum: ACCENT_COLOR_OPTIONS,
      default: "#000000",
    },
  },
  subSchemaOptions
);

const resumeSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    title: {
      type: String,
      default: "Untitled Resume",
      trim: true,
      maxlength: 120,
    },
    templateId: {
      type: String,
      enum: ALLOWED_TEMPLATE_IDS,
      default: DEFAULT_TEMPLATE_ID,
    },
    schemaVersion: {
      type: String,
      default: RESUME_SCHEMA_VERSION,
      immutable: true,
    },
    revision: {
      type: Number,
      default: 1,
      min: 1,
    },
    personalInfo: {
      type: personalInfoSchema,
      default: createDefaultPersonalInfo,
    },
    summary: {
      type: String,
      default: "",
      trim: true,
      maxlength: 3000,
    },
    education: {
      type: [educationEntrySchema],
      default: () => [],
    },
    technicalSkills: {
      type: [skillGroupSchema],
      default: () => [],
    },
    experience: {
      type: [experienceEntrySchema],
      default: () => [],
    },
    projects: {
      type: [projectEntrySchema],
      default: () => [],
    },
    certifications: {
      type: [certificationEntrySchema],
      default: () => [],
    },
    achievements: {
      type: [achievementEntrySchema],
      default: () => [],
    },
    languages: {
      type: [languageEntrySchema],
      default: () => [],
    },
    customSections: {
      type: [customSectionSchema],
      default: () => [],
    },
    sectionMeta: {
      type: sectionMetaSchema,
      default: createDefaultSectionMeta,
    },
    templateSettings: {
      type: templateSettingsSchema,
      default: createDefaultTemplateSettings,
    },
    importIdempotencyKey: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    importPayloadHash: {
      type: String,
      trim: true,
      maxlength: 64,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    minimize: false,
  }
);

resumeSchema.index({ user: 1, updatedAt: -1, _id: -1 });
resumeSchema.index(
  { user: 1, importIdempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { importIdempotencyKey: { $type: "string" } },
  }
);

module.exports = mongoose.model("Resume", resumeSchema);
