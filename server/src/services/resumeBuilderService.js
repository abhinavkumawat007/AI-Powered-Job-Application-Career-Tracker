const crypto = require("crypto");
const Resume = require("../models/Resume");
const {
  RESUME_SCHEMA_VERSION,
  DEFAULT_TEMPLATE_ID,
  createDefaultPersonalInfo,
  createDefaultSectionMeta,
  createDefaultTemplateSettings,
} = require("../config/resumeTemplateConfig");
const {
  ResumeValidationError,
  buildValidatedCreatePayload,
  buildValidatedDuplicatePayload,
  parseAndValidateDuplicateRequest,
  parseAndValidatePatchRequest,
  mergeAndValidateResumePatch,
  parseListResumesQuery,
  toPlainCustomTitles,
} = require("../utils/resumeBuilderValidator");

/**
 * Counts populated resume sections for concise metadata listings.
 * An empty draft has sectionCount === 0.
 */
const computeSectionCount = (doc = {}) => {
  let count = 0;
  if (typeof doc.summary === "string" && doc.summary.trim().length > 0) {
    count += 1;
  }
  const arraySections = [
    "education",
    "technicalSkills",
    "experience",
    "projects",
    "certifications",
    "achievements",
    "languages",
  ];
  for (const key of arraySections) {
    if (Array.isArray(doc[key]) && doc[key].length > 0) {
      count += 1;
    }
  }
  if (Array.isArray(doc.customSections)) {
    for (const sec of doc.customSections) {
      if (sec && Array.isArray(sec.items) && sec.items.length > 0) {
        count += 1;
      }
    }
  }
  return count;
};

/**
 * Safe summary serializer for GET /api/resumes.
 * Excludes personalInfo, user ownership fields, internal DB fields, and section bodies.
 */
const serializeResumeSummary = (doc) => ({
  _id: String(doc._id),
  title: doc.title || "Untitled Resume",
  templateId: doc.templateId || DEFAULT_TEMPLATE_ID,
  schemaVersion: doc.schemaVersion || RESUME_SCHEMA_VERSION,
  revision: Number.isSafeInteger(doc.revision) ? doc.revision : 1,
  sectionCount: computeSectionCount(doc),
  createdAt: doc.createdAt || null,
  updatedAt: doc.updatedAt || null,
});

/**
 * Explicit safe serializer for full resume responses (POST, GET /:id, PATCH /:id).
 * Strips user ownership identifiers and __v while preserving revision and schemaVersion.
 */
const serializeResumeFull = (rawDoc) => {
  const doc = typeof rawDoc?.toObject === "function" ? rawDoc.toObject() : rawDoc;
  const personal = doc.personalInfo || createDefaultPersonalInfo();
  const meta = doc.sectionMeta || createDefaultSectionMeta();
  const settings = doc.templateSettings || createDefaultTemplateSettings();

  return {
    _id: String(doc._id),
    title: doc.title || "Untitled Resume",
    templateId: doc.templateId || DEFAULT_TEMPLATE_ID,
    schemaVersion: doc.schemaVersion || RESUME_SCHEMA_VERSION,
    revision: Number.isSafeInteger(doc.revision) ? doc.revision : 1,
    personalInfo: {
      fullName: personal.fullName || "",
      professionalTitle: personal.professionalTitle || "",
      email: personal.email || "",
      phone: personal.phone || "",
      location: personal.location || "",
      linkedin: personal.linkedin || "",
      github: personal.github || "",
      portfolio: personal.portfolio || "",
      additionalLinks: Array.isArray(personal.additionalLinks)
        ? personal.additionalLinks.map((l) => ({
            id: l.id,
            label: l.label || "",
            url: l.url || "",
          }))
        : [],
    },
    summary: doc.summary || "",
    education: Array.isArray(doc.education) ? doc.education : [],
    technicalSkills: Array.isArray(doc.technicalSkills) ? doc.technicalSkills : [],
    experience: Array.isArray(doc.experience) ? doc.experience : [],
    projects: Array.isArray(doc.projects) ? doc.projects : [],
    certifications: Array.isArray(doc.certifications) ? doc.certifications : [],
    achievements: Array.isArray(doc.achievements) ? doc.achievements : [],
    languages: Array.isArray(doc.languages) ? doc.languages : [],
    customSections: Array.isArray(doc.customSections) ? doc.customSections : [],
    sectionMeta: {
      order: Array.isArray(meta.order) ? meta.order : createDefaultSectionMeta().order,
      hiddenSections: Array.isArray(meta.hiddenSections) ? meta.hiddenSections : [],
      customTitles: toPlainCustomTitles(meta.customTitles),
    },
    templateSettings: {
      pageSize: settings.pageSize || "A4",
      fontFamily: settings.fontFamily || "helvetica",
      fontSize: settings.fontSize ?? 10.5,
      lineSpacing: settings.lineSpacing ?? 1.25,
      sectionSpacing: settings.sectionSpacing ?? 12,
      marginPreset: settings.marginPreset || "normal",
      accentColor: settings.accentColor || "#000000",
    },
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
};

const canonicalJsonStringify = (value) => {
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
};

const computeCreatePayloadHash = (validatedPayload) => {
  // Exclude ephemeral generated IDs only? No: frontend creates deterministic payload once per retry!
  return crypto
    .createHash("sha256")
    .update(canonicalJsonStringify(validatedPayload))
    .digest("hex");
};

const createResumeDraft = async ({
  userId,
  body,
  idempotencyKey = null,
  ResumeModel = Resume,
  now = new Date(),
}) => {
  const validated = buildValidatedCreatePayload(body, { now });

  if (!idempotencyKey) {
    const created = await ResumeModel.create({
      ...validated,
      user: userId,
    });
    return {
      resume: serializeResumeFull(created),
      idempotentReplay: false,
    };
  }

  const payloadHash = computeCreatePayloadHash(validated);
  try {
    const created = await ResumeModel.create({
      ...validated,
      user: userId,
      importIdempotencyKey: idempotencyKey,
      importPayloadHash: payloadHash,
    });
    return {
      resume: serializeResumeFull(created),
      idempotentReplay: false,
    };
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await ResumeModel.findOne({
        user: userId,
        importIdempotencyKey: idempotencyKey,
      }).lean();

      if (existing) {
        if (existing.importPayloadHash !== payloadHash) {
          throw new ResumeValidationError(
            "Idempotency-Key was already used for a different resume payload.",
            {
              statusCode: 409,
              code: "IDEMPOTENCY_KEY_CONFLICT",
            }
          );
        }
        return {
          resume: serializeResumeFull(existing),
          idempotentReplay: true,
        };
      }
    }
    throw error;
  }
};

const computeDuplicatePayloadHash = ({
  sourceResumeId,
  expectedRevision,
  requestedTitle,
}) =>
  computeCreatePayloadHash({
    op: "duplicate",
    sourceResumeId: String(sourceResumeId),
    expectedRevision: expectedRevision ?? null,
    requestedTitle: requestedTitle ?? null,
  });

const LIST_METADATA_PROJECTION =
  "title templateId schemaVersion revision summary education technicalSkills experience projects certifications achievements languages customSections createdAt updatedAt";

const duplicateOwnedResume = async ({
  userId,
  resumeId,
  body = {},
  idempotencyKey = null,
  ResumeModel = Resume,
  now = new Date(),
}) => {
  const { expectedRevision, requestedTitle } =
    parseAndValidateDuplicateRequest(body);

  let payloadHash = null;
  if (idempotencyKey) {
    payloadHash = computeDuplicatePayloadHash({
      sourceResumeId: resumeId,
      expectedRevision,
      requestedTitle,
    });

    const existingReplay = await ResumeModel.findOne({
      user: userId,
      importIdempotencyKey: idempotencyKey,
    }).lean();

    if (existingReplay) {
      if (existingReplay.importPayloadHash !== payloadHash) {
        throw new ResumeValidationError(
          "Idempotency-Key was already used for a different resume payload.",
          {
            statusCode: 409,
            code: "IDEMPOTENCY_KEY_CONFLICT",
          }
        );
      }
      return {
        status: "ok",
        resume: serializeResumeFull(existingReplay),
        idempotentReplay: true,
      };
    }
  }

  const sourceDoc = await ResumeModel.findOne({
    _id: resumeId,
    user: userId,
  }).lean();

  if (!sourceDoc) {
    return { status: "not_found" };
  }

  if (
    expectedRevision !== null &&
    sourceDoc.revision !== expectedRevision
  ) {
    return {
      status: "conflict",
      currentRevision: sourceDoc.revision,
    };
  }

  const validatedCopy = buildValidatedDuplicatePayload(sourceDoc, {
    requestedTitle,
    now,
  });

  if (!idempotencyKey) {
    const created = await ResumeModel.create({
      ...validatedCopy,
      user: userId,
    });
    return {
      status: "ok",
      resume: serializeResumeFull(created),
      idempotentReplay: false,
    };
  }

  try {
    const created = await ResumeModel.create({
      ...validatedCopy,
      user: userId,
      importIdempotencyKey: idempotencyKey,
      importPayloadHash: payloadHash,
    });
    return {
      status: "ok",
      resume: serializeResumeFull(created),
      idempotentReplay: false,
    };
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await ResumeModel.findOne({
        user: userId,
        importIdempotencyKey: idempotencyKey,
      }).lean();

      if (existing) {
        if (existing.importPayloadHash !== payloadHash) {
          throw new ResumeValidationError(
            "Idempotency-Key was already used for a different resume payload.",
            {
              statusCode: 409,
              code: "IDEMPOTENCY_KEY_CONFLICT",
            }
          );
        }
        return {
          status: "ok",
          resume: serializeResumeFull(existing),
          idempotentReplay: true,
        };
      }
    }
    throw error;
  }
};

const listUserResumes = async ({
  userId,
  query = {},
  ResumeModel = Resume,
}) => {
  const { page, limit, search, searchRegex, sortKey, sortSpec } =
    parseListResumesQuery(query);
  const skip = (page - 1) * limit;
  const filter = searchRegex
    ? { user: userId, title: searchRegex }
    : { user: userId };

  let cursor = ResumeModel.find(filter);
  if (typeof cursor.select === "function") {
    cursor = cursor.select(LIST_METADATA_PROJECTION);
  }
  if (sortSpec.collation && typeof cursor.collation === "function") {
    cursor = cursor.collation(sortSpec.collation);
  }
  cursor = cursor.sort(sortSpec.sort).skip(skip).limit(limit);

  const [docs, total] = await Promise.all([
    cursor.lean(),
    ResumeModel.countDocuments(filter),
  ]);

  return {
    resumes: docs.map(serializeResumeSummary),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
    query: {
      search,
      sort: sortKey,
    },
  };
};

const getOwnedResume = async ({
  userId,
  resumeId,
  ResumeModel = Resume,
}) => {
  const doc = await ResumeModel.findOne({ _id: resumeId, user: userId }).lean();
  if (!doc) return null;
  return serializeResumeFull(doc);
};

const updateOwnedResume = async ({
  userId,
  resumeId,
  body,
  ResumeModel = Resume,
  now = new Date(),
}) => {
  const { baseRevision, patch } = parseAndValidatePatchRequest(body);

  const existingDoc = await ResumeModel.findOne({
    _id: resumeId,
    user: userId,
  }).lean();

  if (!existingDoc) {
    return { status: "not_found" };
  }

  if (existingDoc.revision !== baseRevision) {
    return {
      status: "conflict",
      currentRevision: existingDoc.revision,
    };
  }

  const { mergedFields, isNoOp } = mergeAndValidateResumePatch(
    existingDoc,
    patch,
    { now }
  );

  if (isNoOp) {
    return {
      status: "ok",
      unchanged: true,
      resume: serializeResumeFull(existingDoc),
    };
  }

  // Atomic conditional write enforcing both user ownership and matching revision.
  const updated = await ResumeModel.findOneAndUpdate(
    {
      _id: resumeId,
      user: userId,
      revision: baseRevision,
    },
    {
      $set: mergedFields,
      $inc: { revision: 1 },
    },
    {
      returnDocument: "after",
      runValidators: true,
      lean: true,
    }
  );

  if (!updated) {
    const latest = await ResumeModel.findOne({
      _id: resumeId,
      user: userId,
    })
      .select("revision")
      .lean();

    if (!latest) {
      return { status: "not_found" };
    }
    return {
      status: "conflict",
      currentRevision: latest.revision,
    };
  }

  return {
    status: "ok",
    unchanged: false,
    resume: serializeResumeFull(updated),
  };
};

const deleteOwnedResume = async ({
  userId,
  resumeId,
  ResumeModel = Resume,
}) => {
  const deleted = await ResumeModel.findOneAndDelete({
    _id: resumeId,
    user: userId,
  }).lean();

  return Boolean(deleted);
};

module.exports = {
  computeSectionCount,
  serializeResumeSummary,
  serializeResumeFull,
  createResumeDraft,
  duplicateOwnedResume,
  listUserResumes,
  getOwnedResume,
  updateOwnedResume,
  deleteOwnedResume,
};
