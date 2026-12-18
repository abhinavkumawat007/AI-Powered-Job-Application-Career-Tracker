const crypto = require("crypto");
const mongoose = require("mongoose");
const {
  RESUME_SCHEMA_VERSION,
  DEFAULT_TEMPLATE_ID,
  ALLOWED_TEMPLATE_IDS,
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
} = require("../config/resumeTemplateConfig");

const MAX_DOCUMENT_BYTES = 256 * 1024;
const MAX_NESTING_DEPTH = 6;

const PROTECTED_ROOT_FIELDS = new Set([
  "_id",
  "id",
  "user",
  "owner",
  "userId",
  "revision",
  "schemaVersion",
  "createdAt",
  "updatedAt",
  "importIdempotencyKey",
  "importPayloadHash",
  "__v",
]);

const MUTABLE_ROOT_FIELDS = [
  "title",
  "templateId",
  "personalInfo",
  "summary",
  "education",
  "technicalSkills",
  "experience",
  "projects",
  "certifications",
  "achievements",
  "languages",
  "customSections",
  "sectionMeta",
  "templateSettings",
];

const POST_ALLOWED_FIELDS = new Set(MUTABLE_ROOT_FIELDS);
const PATCH_ALLOWED_FIELDS = new Set(["baseRevision", ...MUTABLE_ROOT_FIELDS]);
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ENTRY_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Allow normal printable text + \t, \n, \r; reject NUL and unsafe C0 control characters.
const UNSAFE_CONTROL_CHAR_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

const MONTH_NAME_MAP = Object.freeze({
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
});

class ResumeValidationError extends Error {
  constructor(message, { statusCode = 400, code = "VALIDATION_ERROR" } = {}) {
    super(message);
    this.name = "ResumeValidationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const isPlainObject = (val) => {
  if (val === null || typeof val !== "object" || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
};

const isStrictObjectId = (id) =>
  typeof id === "string" &&
  /^[0-9a-fA-F]{24}$/.test(id) &&
  mongoose.isObjectIdOrHexString(id);

/**
 * Recursively guards against prototype-pollution keys, MongoDB operator keys,
 * dotted paths, non-plain objects, and unbounded nesting depth.
 */
const assertSafePayloadShape = (value, pathLabel = "body", depth = 0) => {
  if (depth > MAX_NESTING_DEPTH) {
    throw new ResumeValidationError(
      `Payload nesting exceeds maximum allowed depth (${MAX_NESTING_DEPTH}) at ${pathLabel}.`
    );
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertSafePayloadShape(value[i], `${pathLabel}[${i}]`, depth + 1);
    }
    return;
  }

  if (value !== null && typeof value === "object") {
    if (!isPlainObject(value)) {
      throw new ResumeValidationError(
        `Unexpected non-plain object value at ${pathLabel}.`
      );
    }
    for (const key of Object.getOwnPropertyNames(value)) {
      if (DANGEROUS_KEYS.has(key) || key.startsWith("$") || key.includes(".")) {
        throw new ResumeValidationError(
          `Disallowed property name "${key}" at ${pathLabel}.`
        );
      }
      assertSafePayloadShape(value[key], `${pathLabel}.${key}`, depth + 1);
    }
  }
};

const assertAllowedKeys = (obj, allowedSet, label) => {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (PROTECTED_ROOT_FIELDS.has(key) && !allowedSet.has(key)) {
      throw new ResumeValidationError(
        `Protected or server-managed field "${key}" is not allowed in ${label}.`
      );
    }
    if (!allowedSet.has(key)) {
      throw new ResumeValidationError(
        `Unsupported field "${key}" in ${label}.`
      );
    }
  }
};

const normalizePlainText = (
  raw,
  { fieldName, maxLength, preserveNewlines = false }
) => {
  if (typeof raw !== "string") {
    throw new ResumeValidationError(`${fieldName} must be a string.`);
  }
  if (UNSAFE_CONTROL_CHAR_REGEX.test(raw)) {
    throw new ResumeValidationError(
      `${fieldName} contains disallowed control characters.`
    );
  }
  let normalized = raw.replace(/\r\n/g, "\n");
  if (!preserveNewlines) {
    normalized = normalized.replace(/[\r\n]+/g, " ");
  }
  normalized = normalized.trim();
  if (normalized.length > maxLength) {
    throw new ResumeValidationError(
      `${fieldName} exceeds maximum length of ${maxLength} characters.`
    );
  }
  return normalized;
};

const validateOptionalEmail = (raw, fieldName) => {
  const email = normalizePlainText(raw, { fieldName, maxLength: 160 });
  if (!email) return "";
  if (email.includes("<") || email.includes(">") || !EMAIL_REGEX.test(email)) {
    throw new ResumeValidationError(`${fieldName} must be a valid email address.`);
  }
  return email;
};

const validateSafeHttpUrl = (raw, fieldName) => {
  const trimmed = normalizePlainText(raw, { fieldName, maxLength: 300 });
  if (!trimmed) return "";
  if (/\s/.test(trimmed)) {
    throw new ResumeValidationError(`${fieldName} must not contain whitespace.`);
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ResumeValidationError(`${fieldName} must be a valid HTTP/HTTPS URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ResumeValidationError(
      `${fieldName} uses unsupported URL scheme "${parsed.protocol}". Only http and https are allowed.`
    );
  }
  if (parsed.username || parsed.password) {
    throw new ResumeValidationError(
      `${fieldName} must not contain embedded URL credentials.`
    );
  }
  if (!parsed.hostname || !parsed.hostname.includes(".") || parsed.hostname.startsWith(".") || parsed.hostname.endsWith(".")) {
    throw new ResumeValidationError(`${fieldName} must contain a valid hostname.`);
  }
  return trimmed;
};

const validateBooleanFlag = (raw, fieldName, defaultValue = false) => {
  if (raw === undefined) return defaultValue;
  if (typeof raw !== "boolean") {
    throw new ResumeValidationError(`${fieldName} must be a boolean.`);
  }
  return raw;
};

const validateStringArray = (raw, { fieldName, maxItems, maxItemLength }) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError(`${fieldName} must be an array.`);
  }
  if (raw.length > maxItems) {
    throw new ResumeValidationError(
      `${fieldName} exceeds maximum of ${maxItems} items.`
    );
  }
  return raw.map((item, idx) =>
    normalizePlainText(item, {
      fieldName: `${fieldName}[${idx}]`,
      maxLength: maxItemLength,
    })
  );
};

const generateEntryId = (prefix) =>
  `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

const resolveEntryId = (
  rawId,
  { prefix, seenIds, scopeLabel, forbiddenLowerSet = null }
) => {
  if (rawId === undefined) {
    let generated = generateEntryId(prefix);
    while (seenIds.has(generated)) {
      generated = generateEntryId(prefix);
    }
    seenIds.add(generated);
    return { id: generated, wasGenerated: true };
  }

  if (typeof rawId !== "string") {
    throw new ResumeValidationError(
      `Invalid entry identifier in ${scopeLabel}: id must be a string.`
    );
  }
  const trimmed = rawId.trim();
  if (!ENTRY_ID_REGEX.test(trimmed)) {
    throw new ResumeValidationError(
      `Malformed identifier "${trimmed}" in ${scopeLabel}. Expected 3-64 alphanumeric, '-' or '_' characters.`
    );
  }
  if (forbiddenLowerSet && forbiddenLowerSet.has(trimmed.toLowerCase())) {
    throw new ResumeValidationError(
      `Custom section identifier "${trimmed}" collides with a reserved section key.`
    );
  }
  if (seenIds.has(trimmed)) {
    throw new ResumeValidationError(
      `Duplicate identifier "${trimmed}" in ${scopeLabel}.`
    );
  }
  seenIds.add(trimmed);
  return { id: trimmed, wasGenerated: false };
};

/**
 * Validates and parses partial resume dates: YYYY, YYYY-MM, MM/YYYY, Mon YYYY,
 * Present, and Expected <date>.
 */
const parsePartialDate = (
  raw,
  { fieldName, allowPresent = false, allowExpected = false }
) => {
  const value = normalizePlainText(raw, { fieldName, maxLength: 24 });
  if (!value) {
    return { value: "", parsed: null };
  }

  if (/^present$/i.test(value)) {
    if (!allowPresent) {
      throw new ResumeValidationError(
        `"Present" is not supported for ${fieldName}.`
      );
    }
    return {
      value: "Present",
      parsed: { isPresent: true, isExpected: false, year: null, month: null },
    };
  }

  let isExpected = false;
  let core = value;
  const expectedMatch = value.match(/^expected\s+(.+)$/i);
  if (expectedMatch) {
    if (!allowExpected) {
      throw new ResumeValidationError(
        `"Expected" graduation/expiry format is not supported for ${fieldName}.`
      );
    }
    isExpected = true;
    core = expectedMatch[1].trim();
  }

  let year = null;
  let month = null;
  let formattedCore = core;

  const yearOnly = core.match(/^(\d{4})$/);
  const ym = core.match(/^(\d{4})-(\d{1,2})$/);
  const my = core.match(/^(\d{1,2})\/(\d{4})$/);
  const monthNameYear = core.match(/^([A-Za-z]+)\s+(\d{4})$/);

  if (yearOnly) {
    year = Number(yearOnly[1]);
  } else if (ym) {
    year = Number(ym[1]);
    month = Number(ym[2]);
    if (month < 1 || month > 12) {
      throw new ResumeValidationError(`${fieldName} contains an invalid month.`);
    }
    formattedCore = `${year}-${String(month).padStart(2, "0")}`;
  } else if (my) {
    month = Number(my[1]);
    year = Number(my[2]);
    if (month < 1 || month > 12) {
      throw new ResumeValidationError(`${fieldName} contains an invalid month.`);
    }
    formattedCore = `${String(month).padStart(2, "0")}/${year}`;
  } else if (monthNameYear) {
    const mKey = monthNameYear[1].toLowerCase();
    month = MONTH_NAME_MAP[mKey] || 0;
    year = Number(monthNameYear[2]);
    if (!month) {
      throw new ResumeValidationError(
        `${fieldName} contains an unrecognized month name "${monthNameYear[1]}".`
      );
    }
    const capitalizedMonth =
      monthNameYear[1].charAt(0).toUpperCase() +
      monthNameYear[1].slice(1).toLowerCase();
    formattedCore = `${capitalizedMonth} ${year}`;
  } else {
    throw new ResumeValidationError(
      `${fieldName} has invalid date format "${value}". Use YYYY, YYYY-MM, MM/YYYY, or Month YYYY.`
    );
  }

  if (year < 1950 || year > 2099) {
    throw new ResumeValidationError(
      `${fieldName} year (${year}) is outside valid bounds (1950-2099).`
    );
  }

  return {
    value: isExpected ? `Expected ${formattedCore}` : formattedCore,
    parsed: { isPresent: false, isExpected, year, month },
  };
};

const compareParsedDates = (startParsed, endParsed) => {
  if (!startParsed || !endParsed || endParsed.isPresent || startParsed.isPresent) {
    return 0;
  }
  const startMonth = startParsed.month ?? 1;
  const endMonth = endParsed.month ?? 12;
  const startKey = startParsed.year * 12 + startMonth;
  const endKey = endParsed.year * 12 + endMonth;
  return endKey - startKey;
};

const isBeforeCurrentMonth = (parsedDate, now = new Date()) => {
  if (!parsedDate || parsedDate.isPresent || parsedDate.isExpected) return false;
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  const checkMonth = parsedDate.month ?? 12;
  return parsedDate.year * 12 + checkMonth < currentYear * 12 + currentMonth;
};

const validatePersonalInfoUpdate = (raw, existing = createDefaultPersonalInfo()) => {
  if (!isPlainObject(raw)) {
    throw new ResumeValidationError("personalInfo must be a plain object.");
  }
  const allowedKeys = new Set([
    "fullName",
    "professionalTitle",
    "email",
    "phone",
    "location",
    "linkedin",
    "github",
    "portfolio",
    "additionalLinks",
  ]);
  assertAllowedKeys(raw, allowedKeys, "personalInfo");

  const next = {
    fullName: existing.fullName || "",
    professionalTitle: existing.professionalTitle || "",
    email: existing.email || "",
    phone: existing.phone || "",
    location: existing.location || "",
    linkedin: existing.linkedin || "",
    github: existing.github || "",
    portfolio: existing.portfolio || "",
    additionalLinks: Array.isArray(existing.additionalLinks)
      ? existing.additionalLinks.map((l) => ({ ...l }))
      : [],
  };

  if (raw.fullName !== undefined) {
    next.fullName = normalizePlainText(raw.fullName, {
      fieldName: "personalInfo.fullName",
      maxLength: 100,
    });
  }
  if (raw.professionalTitle !== undefined) {
    next.professionalTitle = normalizePlainText(raw.professionalTitle, {
      fieldName: "personalInfo.professionalTitle",
      maxLength: 120,
    });
  }
  if (raw.email !== undefined) {
    next.email = validateOptionalEmail(raw.email, "personalInfo.email");
  }
  if (raw.phone !== undefined) {
    next.phone = normalizePlainText(raw.phone, {
      fieldName: "personalInfo.phone",
      maxLength: 40,
    });
  }
  if (raw.location !== undefined) {
    next.location = normalizePlainText(raw.location, {
      fieldName: "personalInfo.location",
      maxLength: 120,
    });
  }
  if (raw.linkedin !== undefined) {
    next.linkedin = validateSafeHttpUrl(raw.linkedin, "personalInfo.linkedin");
  }
  if (raw.github !== undefined) {
    next.github = validateSafeHttpUrl(raw.github, "personalInfo.github");
  }
  if (raw.portfolio !== undefined) {
    next.portfolio = validateSafeHttpUrl(raw.portfolio, "personalInfo.portfolio");
  }
  if (raw.additionalLinks !== undefined) {
    if (!Array.isArray(raw.additionalLinks)) {
      throw new ResumeValidationError(
        "personalInfo.additionalLinks must be an array."
      );
    }
    if (raw.additionalLinks.length > 5) {
      throw new ResumeValidationError(
        "personalInfo.additionalLinks exceeds maximum of 5 items."
      );
    }
    const linkIds = new Set();
    const linkAllowed = new Set(["id", "label", "url"]);
    next.additionalLinks = raw.additionalLinks.map((item, idx) => {
      if (!isPlainObject(item)) {
        throw new ResumeValidationError(
          `personalInfo.additionalLinks[${idx}] must be an object.`
        );
      }
      assertAllowedKeys(item, linkAllowed, `personalInfo.additionalLinks[${idx}]`);
      const { id } = resolveEntryId(item.id, {
        prefix: "lnk",
        seenIds: linkIds,
        scopeLabel: "personalInfo.additionalLinks",
      });
      return {
        id,
        label:
          item.label !== undefined
            ? normalizePlainText(item.label, {
                fieldName: `personalInfo.additionalLinks[${idx}].label`,
                maxLength: 60,
              })
            : "",
        url:
          item.url !== undefined
            ? validateSafeHttpUrl(
                item.url,
                `personalInfo.additionalLinks[${idx}].url`
              )
            : "",
      };
    });
  }

  return next;
};

const validateEducationArray = (raw, now = new Date()) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("education must be an array.");
  }
  if (raw.length > 15) {
    throw new ResumeValidationError("education exceeds maximum of 15 entries.");
  }
  const allowed = new Set([
    "id",
    "institution",
    "degree",
    "fieldOfStudy",
    "location",
    "startDate",
    "endDate",
    "currentlyStudying",
    "academicScore",
    "description",
  ]);
  const seenIds = new Set();

  return raw.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new ResumeValidationError(`education[${idx}] must be an object.`);
    }
    assertAllowedKeys(entry, allowed, `education[${idx}]`);
    const { id } = resolveEntryId(entry.id, {
      prefix: "edu",
      seenIds,
      scopeLabel: "education",
    });

    const currentlyStudying = validateBooleanFlag(
      entry.currentlyStudying,
      `education[${idx}].currentlyStudying`,
      false
    );
    const start =
      entry.startDate !== undefined
        ? parsePartialDate(entry.startDate, {
            fieldName: `education[${idx}].startDate`,
            allowPresent: false,
            allowExpected: false,
          })
        : { value: "", parsed: null };
    const end =
      entry.endDate !== undefined
        ? parsePartialDate(entry.endDate, {
            fieldName: `education[${idx}].endDate`,
            allowPresent: true,
            allowExpected: true,
          })
        : { value: "", parsed: null };

    if (end.parsed?.isPresent && !currentlyStudying) {
      throw new ResumeValidationError(
        `education[${idx}].endDate cannot be "Present" when currentlyStudying is false.`
      );
    }
    if (
      currentlyStudying &&
      end.parsed &&
      !end.parsed.isPresent &&
      !end.parsed.isExpected &&
      isBeforeCurrentMonth(end.parsed, now)
    ) {
      throw new ResumeValidationError(
        `education[${idx}].endDate cannot be a past completed date when currentlyStudying is true.`
      );
    }
    if (start.parsed && end.parsed && compareParsedDates(start.parsed, end.parsed) < 0) {
      throw new ResumeValidationError(
        `education[${idx}].endDate cannot be earlier than startDate.`
      );
    }

    return {
      id,
      institution:
        entry.institution !== undefined
          ? normalizePlainText(entry.institution, {
              fieldName: `education[${idx}].institution`,
              maxLength: 160,
            })
          : "",
      degree:
        entry.degree !== undefined
          ? normalizePlainText(entry.degree, {
              fieldName: `education[${idx}].degree`,
              maxLength: 120,
            })
          : "",
      fieldOfStudy:
        entry.fieldOfStudy !== undefined
          ? normalizePlainText(entry.fieldOfStudy, {
              fieldName: `education[${idx}].fieldOfStudy`,
              maxLength: 120,
            })
          : "",
      location:
        entry.location !== undefined
          ? normalizePlainText(entry.location, {
              fieldName: `education[${idx}].location`,
              maxLength: 120,
            })
          : "",
      startDate: start.value,
      endDate: end.value,
      currentlyStudying,
      academicScore:
        entry.academicScore !== undefined
          ? normalizePlainText(entry.academicScore, {
              fieldName: `education[${idx}].academicScore`,
              maxLength: 40,
            })
          : "",
      description:
        entry.description !== undefined
          ? normalizePlainText(entry.description, {
              fieldName: `education[${idx}].description`,
              maxLength: 1000,
              preserveNewlines: true,
            })
          : "",
    };
  });
};

const validateTechnicalSkillsArray = (raw) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("technicalSkills must be an array.");
  }
  if (raw.length > 15) {
    throw new ResumeValidationError(
      "technicalSkills exceeds maximum of 15 groups."
    );
  }
  const allowed = new Set(["id", "category", "items"]);
  const seenIds = new Set();

  return raw.map((group, idx) => {
    if (!isPlainObject(group)) {
      throw new ResumeValidationError(
        `technicalSkills[${idx}] must be an object.`
      );
    }
    assertAllowedKeys(group, allowed, `technicalSkills[${idx}]`);
    const { id } = resolveEntryId(group.id, {
      prefix: "skl",
      seenIds,
      scopeLabel: "technicalSkills",
    });

    return {
      id,
      category:
        group.category !== undefined
          ? normalizePlainText(group.category, {
              fieldName: `technicalSkills[${idx}].category`,
              maxLength: 60,
            })
          : "",
      items:
        group.items !== undefined
          ? validateStringArray(group.items, {
              fieldName: `technicalSkills[${idx}].items`,
              maxItems: 30,
              maxItemLength: 60,
            })
          : [],
    };
  });
};

const validateExperienceArray = (raw) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("experience must be an array.");
  }
  if (raw.length > 25) {
    throw new ResumeValidationError("experience exceeds maximum of 25 entries.");
  }
  const allowed = new Set([
    "id",
    "organization",
    "role",
    "employmentType",
    "location",
    "startDate",
    "endDate",
    "currentlyWorking",
    "bullets",
  ]);
  const seenIds = new Set();

  return raw.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new ResumeValidationError(`experience[${idx}] must be an object.`);
    }
    assertAllowedKeys(entry, allowed, `experience[${idx}]`);
    const { id } = resolveEntryId(entry.id, {
      prefix: "exp",
      seenIds,
      scopeLabel: "experience",
    });

    const currentlyWorking = validateBooleanFlag(
      entry.currentlyWorking,
      `experience[${idx}].currentlyWorking`,
      false
    );

    let employmentType = "";
    if (entry.employmentType !== undefined) {
      if (typeof entry.employmentType !== "string") {
        throw new ResumeValidationError(
          `experience[${idx}].employmentType must be a string.`
        );
      }
      if (!EMPLOYMENT_TYPE_OPTIONS.includes(entry.employmentType)) {
        throw new ResumeValidationError(
          `Unsupported employmentType "${entry.employmentType}" at experience[${idx}].`
        );
      }
      employmentType = entry.employmentType;
    }

    const start =
      entry.startDate !== undefined
        ? parsePartialDate(entry.startDate, {
            fieldName: `experience[${idx}].startDate`,
            allowPresent: false,
            allowExpected: false,
          })
        : { value: "", parsed: null };
    const end =
      entry.endDate !== undefined
        ? parsePartialDate(entry.endDate, {
            fieldName: `experience[${idx}].endDate`,
            allowPresent: true,
            allowExpected: false,
          })
        : { value: "", parsed: null };

    if (currentlyWorking && end.value && !end.parsed?.isPresent) {
      throw new ResumeValidationError(
        `experience[${idx}].endDate must be empty or "Present" when currentlyWorking is true.`
      );
    }
    if (!currentlyWorking && end.parsed?.isPresent) {
      throw new ResumeValidationError(
        `experience[${idx}].endDate cannot be "Present" when currentlyWorking is false.`
      );
    }
    if (start.parsed && end.parsed && compareParsedDates(start.parsed, end.parsed) < 0) {
      throw new ResumeValidationError(
        `experience[${idx}].endDate cannot be earlier than startDate.`
      );
    }

    return {
      id,
      organization:
        entry.organization !== undefined
          ? normalizePlainText(entry.organization, {
              fieldName: `experience[${idx}].organization`,
              maxLength: 160,
            })
          : "",
      role:
        entry.role !== undefined
          ? normalizePlainText(entry.role, {
              fieldName: `experience[${idx}].role`,
              maxLength: 120,
            })
          : "",
      employmentType,
      location:
        entry.location !== undefined
          ? normalizePlainText(entry.location, {
              fieldName: `experience[${idx}].location`,
              maxLength: 120,
            })
          : "",
      startDate: start.value,
      endDate: end.value,
      currentlyWorking,
      bullets:
        entry.bullets !== undefined
          ? validateStringArray(entry.bullets, {
              fieldName: `experience[${idx}].bullets`,
              maxItems: 12,
              maxItemLength: 500,
            })
          : [],
    };
  });
};

const validateProjectsArray = (raw) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("projects must be an array.");
  }
  if (raw.length > 25) {
    throw new ResumeValidationError("projects exceeds maximum of 25 entries.");
  }
  const allowed = new Set([
    "id",
    "projectName",
    "technologies",
    "startDate",
    "endDate",
    "repositoryUrl",
    "liveUrl",
    "bullets",
  ]);
  const seenIds = new Set();

  return raw.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new ResumeValidationError(`projects[${idx}] must be an object.`);
    }
    assertAllowedKeys(entry, allowed, `projects[${idx}]`);
    const { id } = resolveEntryId(entry.id, {
      prefix: "prj",
      seenIds,
      scopeLabel: "projects",
    });

    const start =
      entry.startDate !== undefined
        ? parsePartialDate(entry.startDate, {
            fieldName: `projects[${idx}].startDate`,
            allowPresent: false,
            allowExpected: false,
          })
        : { value: "", parsed: null };
    const end =
      entry.endDate !== undefined
        ? parsePartialDate(entry.endDate, {
            fieldName: `projects[${idx}].endDate`,
            allowPresent: true,
            allowExpected: false,
          })
        : { value: "", parsed: null };

    if (start.parsed && end.parsed && compareParsedDates(start.parsed, end.parsed) < 0) {
      throw new ResumeValidationError(
        `projects[${idx}].endDate cannot be earlier than startDate.`
      );
    }

    return {
      id,
      projectName:
        entry.projectName !== undefined
          ? normalizePlainText(entry.projectName, {
              fieldName: `projects[${idx}].projectName`,
              maxLength: 160,
            })
          : "",
      technologies:
        entry.technologies !== undefined
          ? validateStringArray(entry.technologies, {
              fieldName: `projects[${idx}].technologies`,
              maxItems: 20,
              maxItemLength: 60,
            })
          : [],
      startDate: start.value,
      endDate: end.value,
      repositoryUrl:
        entry.repositoryUrl !== undefined
          ? validateSafeHttpUrl(
              entry.repositoryUrl,
              `projects[${idx}].repositoryUrl`
            )
          : "",
      liveUrl:
        entry.liveUrl !== undefined
          ? validateSafeHttpUrl(entry.liveUrl, `projects[${idx}].liveUrl`)
          : "",
      bullets:
        entry.bullets !== undefined
          ? validateStringArray(entry.bullets, {
              fieldName: `projects[${idx}].bullets`,
              maxItems: 12,
              maxItemLength: 500,
            })
          : [],
    };
  });
};

const validateCertificationsArray = (raw) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("certifications must be an array.");
  }
  if (raw.length > 25) {
    throw new ResumeValidationError(
      "certifications exceeds maximum of 25 entries."
    );
  }
  const allowed = new Set([
    "id",
    "certificationName",
    "issuer",
    "issueDate",
    "expirationDate",
    "credentialId",
    "credentialUrl",
  ]);
  const seenIds = new Set();

  return raw.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new ResumeValidationError(
        `certifications[${idx}] must be an object.`
      );
    }
    assertAllowedKeys(entry, allowed, `certifications[${idx}]`);
    const { id } = resolveEntryId(entry.id, {
      prefix: "crt",
      seenIds,
      scopeLabel: "certifications",
    });

    const issue =
      entry.issueDate !== undefined
        ? parsePartialDate(entry.issueDate, {
            fieldName: `certifications[${idx}].issueDate`,
            allowPresent: false,
            allowExpected: false,
          })
        : { value: "", parsed: null };
    const expiration =
      entry.expirationDate !== undefined
        ? parsePartialDate(entry.expirationDate, {
            fieldName: `certifications[${idx}].expirationDate`,
            allowPresent: false,
            allowExpected: true,
          })
        : { value: "", parsed: null };

    if (
      issue.parsed &&
      expiration.parsed &&
      compareParsedDates(issue.parsed, expiration.parsed) < 0
    ) {
      throw new ResumeValidationError(
        `certifications[${idx}].expirationDate cannot be earlier than issueDate.`
      );
    }

    return {
      id,
      certificationName:
        entry.certificationName !== undefined
          ? normalizePlainText(entry.certificationName, {
              fieldName: `certifications[${idx}].certificationName`,
              maxLength: 160,
            })
          : "",
      issuer:
        entry.issuer !== undefined
          ? normalizePlainText(entry.issuer, {
              fieldName: `certifications[${idx}].issuer`,
              maxLength: 120,
            })
          : "",
      issueDate: issue.value,
      expirationDate: expiration.value,
      credentialId:
        entry.credentialId !== undefined
          ? normalizePlainText(entry.credentialId, {
              fieldName: `certifications[${idx}].credentialId`,
              maxLength: 100,
            })
          : "",
      credentialUrl:
        entry.credentialUrl !== undefined
          ? validateSafeHttpUrl(
              entry.credentialUrl,
              `certifications[${idx}].credentialUrl`
            )
          : "",
    };
  });
};

const validateAchievementsArray = (raw) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("achievements must be an array.");
  }
  if (raw.length > 30) {
    throw new ResumeValidationError(
      "achievements exceeds maximum of 30 entries."
    );
  }
  const allowed = new Set(["id", "text"]);
  const seenIds = new Set();

  return raw.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new ResumeValidationError(
        `achievements[${idx}] must be an object.`
      );
    }
    assertAllowedKeys(entry, allowed, `achievements[${idx}]`);
    const { id } = resolveEntryId(entry.id, {
      prefix: "ach",
      seenIds,
      scopeLabel: "achievements",
    });

    return {
      id,
      text:
        entry.text !== undefined
          ? normalizePlainText(entry.text, {
              fieldName: `achievements[${idx}].text`,
              maxLength: 400,
            })
          : "",
    };
  });
};

const validateLanguagesArray = (raw) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("languages must be an array.");
  }
  if (raw.length > 20) {
    throw new ResumeValidationError("languages exceeds maximum of 20 entries.");
  }
  const allowed = new Set(["id", "name", "proficiency"]);
  const seenIds = new Set();

  return raw.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new ResumeValidationError(`languages[${idx}] must be an object.`);
    }
    assertAllowedKeys(entry, allowed, `languages[${idx}]`);
    const { id } = resolveEntryId(entry.id, {
      prefix: "lng",
      seenIds,
      scopeLabel: "languages",
    });

    return {
      id,
      name:
        entry.name !== undefined
          ? normalizePlainText(entry.name, {
              fieldName: `languages[${idx}].name`,
              maxLength: 60,
            })
          : "",
      proficiency:
        entry.proficiency !== undefined
          ? normalizePlainText(entry.proficiency, {
              fieldName: `languages[${idx}].proficiency`,
              maxLength: 60,
            })
          : "",
    };
  });
};

const validateCustomSectionsArray = (raw) => {
  if (!Array.isArray(raw)) {
    throw new ResumeValidationError("customSections must be an array.");
  }
  if (raw.length > 5) {
    throw new ResumeValidationError(
      "customSections exceeds maximum of 5 custom sections."
    );
  }
  const sectionAllowed = new Set(["id", "title", "items"]);
  const itemAllowed = new Set([
    "id",
    "heading",
    "subheading",
    "dateLabel",
    "description",
    "bullets",
  ]);
  const seenSectionIds = new Set();
  const newlyGeneratedSectionIds = new Set();

  const sections = raw.map((sec, idx) => {
    if (!isPlainObject(sec)) {
      throw new ResumeValidationError(
        `customSections[${idx}] must be an object.`
      );
    }
    assertAllowedKeys(sec, sectionAllowed, `customSections[${idx}]`);

    const { id, wasGenerated } = resolveEntryId(sec.id, {
      prefix: "custom",
      seenIds: seenSectionIds,
      scopeLabel: "customSections",
      forbiddenLowerSet: RESERVED_SECTION_KEY_SET,
    });
    if (wasGenerated) newlyGeneratedSectionIds.add(id);

    let items = [];
    if (sec.items !== undefined) {
      if (!Array.isArray(sec.items)) {
        throw new ResumeValidationError(
          `customSections[${idx}].items must be an array.`
        );
      }
      if (sec.items.length > 15) {
        throw new ResumeValidationError(
          `customSections[${idx}].items exceeds maximum of 15 entries.`
        );
      }
      const itemIds = new Set();
      items = sec.items.map((item, j) => {
        if (!isPlainObject(item)) {
          throw new ResumeValidationError(
            `customSections[${idx}].items[${j}] must be an object.`
          );
        }
        assertAllowedKeys(
          item,
          itemAllowed,
          `customSections[${idx}].items[${j}]`
        );
        const resolvedItem = resolveEntryId(item.id, {
          prefix: "cit",
          seenIds: itemIds,
          scopeLabel: `customSections[${idx}].items`,
        });

        return {
          id: resolvedItem.id,
          heading:
            item.heading !== undefined
              ? normalizePlainText(item.heading, {
                  fieldName: `customSections[${idx}].items[${j}].heading`,
                  maxLength: 160,
                })
              : "",
          subheading:
            item.subheading !== undefined
              ? normalizePlainText(item.subheading, {
                  fieldName: `customSections[${idx}].items[${j}].subheading`,
                  maxLength: 160,
                })
              : "",
          dateLabel:
            item.dateLabel !== undefined
              ? normalizePlainText(item.dateLabel, {
                  fieldName: `customSections[${idx}].items[${j}].dateLabel`,
                  maxLength: 40,
                })
              : "",
          description:
            item.description !== undefined
              ? normalizePlainText(item.description, {
                  fieldName: `customSections[${idx}].items[${j}].description`,
                  maxLength: 1000,
                  preserveNewlines: true,
                })
              : "",
          bullets:
            item.bullets !== undefined
              ? validateStringArray(item.bullets, {
                  fieldName: `customSections[${idx}].items[${j}].bullets`,
                  maxItems: 8,
                  maxItemLength: 500,
                })
              : [],
        };
      });
    }

    return {
      id,
      title:
        sec.title !== undefined
          ? normalizePlainText(sec.title, {
              fieldName: `customSections[${idx}].title`,
              maxLength: 80,
            })
          : "",
      items,
    };
  });

  return { sections, newlyGeneratedSectionIds };
};

const validateTemplateSettingsUpdate = (
  raw,
  existing = createDefaultTemplateSettings()
) => {
  if (!isPlainObject(raw)) {
    throw new ResumeValidationError("templateSettings must be a plain object.");
  }
  const allowed = new Set([
    "pageSize",
    "fontFamily",
    "fontSize",
    "lineSpacing",
    "sectionSpacing",
    "marginPreset",
    "accentColor",
  ]);
  assertAllowedKeys(raw, allowed, "templateSettings");

  const next = {
    pageSize: existing.pageSize ?? "A4",
    fontFamily: existing.fontFamily ?? "helvetica",
    fontSize: existing.fontSize ?? TEMPLATE_SETTING_LIMITS.fontSize.default,
    lineSpacing:
      existing.lineSpacing ?? TEMPLATE_SETTING_LIMITS.lineSpacing.default,
    sectionSpacing:
      existing.sectionSpacing ?? TEMPLATE_SETTING_LIMITS.sectionSpacing.default,
    marginPreset: existing.marginPreset ?? "normal",
    accentColor: existing.accentColor ?? "#000000",
  };

  if (raw.pageSize !== undefined) {
    if (typeof raw.pageSize !== "string" || !PAGE_SIZE_OPTIONS.includes(raw.pageSize)) {
      throw new ResumeValidationError(
        `Unsupported pageSize. Allowed values: ${PAGE_SIZE_OPTIONS.join(", ")}.`
      );
    }
    next.pageSize = raw.pageSize;
  }

  if (raw.fontFamily !== undefined) {
    if (
      typeof raw.fontFamily !== "string" ||
      !FONT_FAMILY_OPTIONS.includes(raw.fontFamily)
    ) {
      throw new ResumeValidationError(
        `Unsupported fontFamily. Allowed values: ${FONT_FAMILY_OPTIONS.join(", ")}.`
      );
    }
    next.fontFamily = raw.fontFamily;
  }

  const validateNumericSetting = (value, name, bounds) => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new ResumeValidationError(`templateSettings.${name} must be a finite number.`);
    }
    if (value < bounds.min || value > bounds.max) {
      throw new ResumeValidationError(
        `templateSettings.${name} must be between ${bounds.min} and ${bounds.max}.`
      );
    }
    return Number(value.toFixed(2));
  };

  if (raw.fontSize !== undefined) {
    next.fontSize = validateNumericSetting(
      raw.fontSize,
      "fontSize",
      TEMPLATE_SETTING_LIMITS.fontSize
    );
  }
  if (raw.lineSpacing !== undefined) {
    next.lineSpacing = validateNumericSetting(
      raw.lineSpacing,
      "lineSpacing",
      TEMPLATE_SETTING_LIMITS.lineSpacing
    );
  }
  if (raw.sectionSpacing !== undefined) {
    next.sectionSpacing = validateNumericSetting(
      raw.sectionSpacing,
      "sectionSpacing",
      TEMPLATE_SETTING_LIMITS.sectionSpacing
    );
  }

  if (raw.marginPreset !== undefined) {
    if (
      typeof raw.marginPreset !== "string" ||
      !MARGIN_PRESET_OPTIONS.includes(raw.marginPreset)
    ) {
      throw new ResumeValidationError(
        `Unsupported marginPreset. Allowed values: ${MARGIN_PRESET_OPTIONS.join(", ")}.`
      );
    }
    next.marginPreset = raw.marginPreset;
  }

  if (raw.accentColor !== undefined) {
    if (
      typeof raw.accentColor !== "string" ||
      !ACCENT_COLOR_OPTIONS.includes(raw.accentColor)
    ) {
      throw new ResumeValidationError(
        `Unsupported accentColor. Initial template is strictly black-on-white (${ACCENT_COLOR_OPTIONS.join(", ")}).`
      );
    }
    next.accentColor = raw.accentColor;
  }

  return next;
};

const toPlainCustomTitles = (rawTitles) => {
  if (!rawTitles) return {};
  if (rawTitles instanceof Map) return Object.fromEntries(rawTitles.entries());
  if (isPlainObject(rawTitles)) return { ...rawTitles };
  return {};
};

/**
 * Validates sectionMeta against the full resulting resume document's built-in
 * and custom section keys, enforcing uniqueness, no unknown/deleted keys, and
 * consistent auto-sync when sectionMeta is omitted during customSection edits.
 */
const validateAndReconcileSectionMeta = (
  rawMeta,
  existingMeta = createDefaultSectionMeta(),
  customSections = [],
  newlyGeneratedCustomIds = new Set()
) => {
  const allowedMetaKeys = new Set(["order", "hiddenSections", "customTitles"]);
  if (rawMeta !== undefined) {
    if (!isPlainObject(rawMeta)) {
      throw new ResumeValidationError("sectionMeta must be a plain object.");
    }
    assertAllowedKeys(rawMeta, allowedMetaKeys, "sectionMeta");
  }

  const validKeysList = [
    ...BUILT_IN_SECTION_KEYS,
    ...customSections.map((s) => s.id),
  ];
  const validKeySet = new Set(validKeysList);

  // 1. sectionMeta.order
  let nextOrder;
  if (rawMeta && rawMeta.order !== undefined) {
    if (!Array.isArray(rawMeta.order)) {
      throw new ResumeValidationError("sectionMeta.order must be an array.");
    }
    const seen = new Set();
    nextOrder = [];
    for (let i = 0; i < rawMeta.order.length; i++) {
      const key = rawMeta.order[i];
      if (typeof key !== "string" || !validKeySet.has(key)) {
        throw new ResumeValidationError(
          `sectionMeta.order contains unknown or deleted section key "${String(key)}".`
        );
      }
      if (seen.has(key)) {
        throw new ResumeValidationError(
          `sectionMeta.order contains duplicate section key "${key}".`
        );
      }
      seen.add(key);
      nextOrder.push(key);
    }
    // Auto-append only custom sections whose IDs were server-generated in this same request.
    for (const generatedId of newlyGeneratedCustomIds) {
      if (!seen.has(generatedId)) {
        seen.add(generatedId);
        nextOrder.push(generatedId);
      }
    }
    // Reject explicitly supplied sectionMeta.order if it omitted any active section.
    for (const activeKey of validKeysList) {
      if (!seen.has(activeKey)) {
        throw new ResumeValidationError(
          `sectionMeta.order omitted active section "${activeKey}". Include every active section key.`
        );
      }
    }
  } else {
    const baseOrder = Array.isArray(existingMeta?.order)
      ? existingMeta.order
      : BUILT_IN_SECTION_KEYS;
    const seen = new Set();
    nextOrder = [];
    for (const key of baseOrder) {
      if (validKeySet.has(key) && !seen.has(key)) {
        seen.add(key);
        nextOrder.push(key);
      }
    }
    for (const activeKey of validKeysList) {
      if (!seen.has(activeKey)) {
        seen.add(activeKey);
        nextOrder.push(activeKey);
      }
    }
  }

  // 2. sectionMeta.hiddenSections
  let nextHidden;
  if (rawMeta && rawMeta.hiddenSections !== undefined) {
    if (!Array.isArray(rawMeta.hiddenSections)) {
      throw new ResumeValidationError(
        "sectionMeta.hiddenSections must be an array."
      );
    }
    const seen = new Set();
    nextHidden = [];
    for (const key of rawMeta.hiddenSections) {
      if (typeof key !== "string" || !validKeySet.has(key)) {
        throw new ResumeValidationError(
          `sectionMeta.hiddenSections contains unknown or deleted section key "${String(key)}".`
        );
      }
      if (seen.has(key)) {
        throw new ResumeValidationError(
          `sectionMeta.hiddenSections contains duplicate section key "${key}".`
        );
      }
      seen.add(key);
      nextHidden.push(key);
    }
  } else {
    const baseHidden = Array.isArray(existingMeta?.hiddenSections)
      ? existingMeta.hiddenSections
      : [];
    nextHidden = [...new Set(baseHidden.filter((k) => validKeySet.has(k)))];
  }

  // 3. sectionMeta.customTitles
  const existingTitles = toPlainCustomTitles(existingMeta?.customTitles);
  const nextTitles = {};
  for (const [k, v] of Object.entries(existingTitles)) {
    if (validKeySet.has(k) && typeof v === "string" && v.trim()) {
      nextTitles[k] = v.trim();
    }
  }

  if (rawMeta && rawMeta.customTitles !== undefined) {
    if (!isPlainObject(rawMeta.customTitles)) {
      throw new ResumeValidationError(
        "sectionMeta.customTitles must be a plain object."
      );
    }
    for (const [key, titleVal] of Object.entries(rawMeta.customTitles)) {
      if (!validKeySet.has(key)) {
        throw new ResumeValidationError(
          `sectionMeta.customTitles contains unsupported or deleted section key "${key}".`
        );
      }
      if (titleVal === null) {
        delete nextTitles[key];
        continue;
      }
      const normalizedTitle = normalizePlainText(titleVal, {
        fieldName: `sectionMeta.customTitles.${key}`,
        maxLength: 60,
      });
      if (!normalizedTitle) {
        delete nextTitles[key];
      } else {
        nextTitles[key] = normalizedTitle;
      }
    }
  }

  return {
    order: nextOrder,
    hiddenSections: nextHidden,
    customTitles: nextTitles,
  };
};

const assertTotalDocumentSizeWithinLimit = (doc) => {
  const bytes = Buffer.byteLength(JSON.stringify(doc), "utf8");
  if (bytes > MAX_DOCUMENT_BYTES) {
    throw new ResumeValidationError(
      `Resulting resume document (${bytes} bytes) exceeds maximum allowed size (${MAX_DOCUMENT_BYTES} bytes).`,
      { statusCode: 413, code: "PAYLOAD_TOO_LARGE" }
    );
  }
};

const validateTemplateId = (raw) => {
  if (typeof raw !== "string" || !ALLOWED_TEMPLATE_IDS.includes(raw)) {
    throw new ResumeValidationError(
      `Unsupported templateId "${String(raw)}". Supported templates: ${ALLOWED_TEMPLATE_IDS.join(", ")}.`
    );
  }
  return raw;
};

/**
 * Validates and constructs a complete Resume document payload for POST /api/resumes.
 */
const buildValidatedCreatePayload = (body = {}, { now = new Date() } = {}) => {
  const payload = body === undefined ? {} : body;
  if (!isPlainObject(payload)) {
    throw new ResumeValidationError("Request body must be a JSON object.");
  }
  assertSafePayloadShape(payload, "body");
  assertAllowedKeys(payload, POST_ALLOWED_FIELDS, "POST /api/resumes");

  const customResult =
    payload.customSections !== undefined
      ? validateCustomSectionsArray(payload.customSections)
      : { sections: [], newlyGeneratedSectionIds: new Set() };

  const doc = {
    title:
      payload.title !== undefined
        ? normalizePlainText(payload.title, {
            fieldName: "title",
            maxLength: 120,
          }) || "Untitled Resume"
        : "Untitled Resume",
    templateId:
      payload.templateId !== undefined
        ? validateTemplateId(payload.templateId)
        : DEFAULT_TEMPLATE_ID,
    schemaVersion: RESUME_SCHEMA_VERSION,
    revision: 1,
    personalInfo:
      payload.personalInfo !== undefined
        ? validatePersonalInfoUpdate(payload.personalInfo)
        : createDefaultPersonalInfo(),
    summary:
      payload.summary !== undefined
        ? normalizePlainText(payload.summary, {
            fieldName: "summary",
            maxLength: 3000,
            preserveNewlines: true,
          })
        : "",
    education:
      payload.education !== undefined
        ? validateEducationArray(payload.education, now)
        : [],
    technicalSkills:
      payload.technicalSkills !== undefined
        ? validateTechnicalSkillsArray(payload.technicalSkills)
        : [],
    experience:
      payload.experience !== undefined
        ? validateExperienceArray(payload.experience)
        : [],
    projects:
      payload.projects !== undefined
        ? validateProjectsArray(payload.projects)
        : [],
    certifications:
      payload.certifications !== undefined
        ? validateCertificationsArray(payload.certifications)
        : [],
    achievements:
      payload.achievements !== undefined
        ? validateAchievementsArray(payload.achievements)
        : [],
    languages:
      payload.languages !== undefined
        ? validateLanguagesArray(payload.languages)
        : [],
    customSections: customResult.sections,
    sectionMeta: validateAndReconcileSectionMeta(
      payload.sectionMeta,
      createDefaultSectionMeta(),
      customResult.sections,
      customResult.newlyGeneratedSectionIds
    ),
    templateSettings:
      payload.templateSettings !== undefined
        ? validateTemplateSettingsUpdate(payload.templateSettings)
        : createDefaultTemplateSettings(),
  };

  assertTotalDocumentSizeWithinLimit(doc);
  return doc;
};

/**
 * Validates PATCH payload semantics (requiring positive safe integer baseRevision
 * and at least one mutable field), then merges onto an existing snapshot and validates
 * the entire resulting state before persistence.
 */
const parseAndValidatePatchRequest = (body) => {
  if (!isPlainObject(body)) {
    throw new ResumeValidationError("Request body must be a JSON object.");
  }
  assertSafePayloadShape(body, "body");
  assertAllowedKeys(body, PATCH_ALLOWED_FIELDS, "PATCH /api/resumes/:id");

  const { baseRevision } = body;
  if (
    typeof baseRevision !== "number" ||
    !Number.isSafeInteger(baseRevision) ||
    baseRevision < 1
  ) {
    throw new ResumeValidationError(
      "baseRevision is required and must be a positive safe integer."
    );
  }

  const mutableSuppliedKeys = MUTABLE_ROOT_FIELDS.filter(
    (field) => body[field] !== undefined
  );
  if (mutableSuppliedKeys.length === 0) {
    throw new ResumeValidationError(
      "Empty PATCH request: provide at least one updatable resume field alongside baseRevision."
    );
  }

  return {
    baseRevision,
    patch: body,
  };
};

const extractComparableState = (doc) => ({
  title: doc.title ?? "Untitled Resume",
  templateId: doc.templateId ?? DEFAULT_TEMPLATE_ID,
  personalInfo: validatePersonalInfoUpdate({}, doc.personalInfo || createDefaultPersonalInfo()),
  summary: doc.summary ?? "",
  education: Array.isArray(doc.education) ? doc.education : [],
  technicalSkills: Array.isArray(doc.technicalSkills) ? doc.technicalSkills : [],
  experience: Array.isArray(doc.experience) ? doc.experience : [],
  projects: Array.isArray(doc.projects) ? doc.projects : [],
  certifications: Array.isArray(doc.certifications) ? doc.certifications : [],
  achievements: Array.isArray(doc.achievements) ? doc.achievements : [],
  languages: Array.isArray(doc.languages) ? doc.languages : [],
  customSections: Array.isArray(doc.customSections) ? doc.customSections : [],
  sectionMeta: {
    order: Array.isArray(doc.sectionMeta?.order)
      ? doc.sectionMeta.order
      : [...BUILT_IN_SECTION_KEYS],
    hiddenSections: Array.isArray(doc.sectionMeta?.hiddenSections)
      ? doc.sectionMeta.hiddenSections
      : [],
    customTitles: toPlainCustomTitles(doc.sectionMeta?.customTitles),
  },
  templateSettings: validateTemplateSettingsUpdate({}, doc.templateSettings || createDefaultTemplateSettings()),
});

const mergeAndValidateResumePatch = (
  existingDoc,
  patch,
  { now = new Date() } = {}
) => {
  const customResult =
    patch.customSections !== undefined
      ? validateCustomSectionsArray(patch.customSections)
      : {
          sections: Array.isArray(existingDoc.customSections)
            ? existingDoc.customSections
            : [],
          newlyGeneratedSectionIds: new Set(),
        };

  const merged = {
    title:
      patch.title !== undefined
        ? normalizePlainText(patch.title, {
            fieldName: "title",
            maxLength: 120,
          }) || "Untitled Resume"
        : existingDoc.title || "Untitled Resume",
    templateId:
      patch.templateId !== undefined
        ? validateTemplateId(patch.templateId)
        : existingDoc.templateId || DEFAULT_TEMPLATE_ID,
    personalInfo:
      patch.personalInfo !== undefined
        ? validatePersonalInfoUpdate(
            patch.personalInfo,
            existingDoc.personalInfo || createDefaultPersonalInfo()
          )
        : validatePersonalInfoUpdate(
            {},
            existingDoc.personalInfo || createDefaultPersonalInfo()
          ),
    summary:
      patch.summary !== undefined
        ? normalizePlainText(patch.summary, {
            fieldName: "summary",
            maxLength: 3000,
            preserveNewlines: true,
          })
        : existingDoc.summary || "",
    education:
      patch.education !== undefined
        ? validateEducationArray(patch.education, now)
        : existingDoc.education || [],
    technicalSkills:
      patch.technicalSkills !== undefined
        ? validateTechnicalSkillsArray(patch.technicalSkills)
        : existingDoc.technicalSkills || [],
    experience:
      patch.experience !== undefined
        ? validateExperienceArray(patch.experience)
        : existingDoc.experience || [],
    projects:
      patch.projects !== undefined
        ? validateProjectsArray(patch.projects)
        : existingDoc.projects || [],
    certifications:
      patch.certifications !== undefined
        ? validateCertificationsArray(patch.certifications)
        : existingDoc.certifications || [],
    achievements:
      patch.achievements !== undefined
        ? validateAchievementsArray(patch.achievements)
        : existingDoc.achievements || [],
    languages:
      patch.languages !== undefined
        ? validateLanguagesArray(patch.languages)
        : existingDoc.languages || [],
    customSections: customResult.sections,
    sectionMeta: validateAndReconcileSectionMeta(
      patch.sectionMeta,
      existingDoc.sectionMeta || createDefaultSectionMeta(),
      customResult.sections,
      customResult.newlyGeneratedSectionIds
    ),
    templateSettings:
      patch.templateSettings !== undefined
        ? validateTemplateSettingsUpdate(
            patch.templateSettings,
            existingDoc.templateSettings || createDefaultTemplateSettings()
          )
        : validateTemplateSettingsUpdate(
            {},
            existingDoc.templateSettings || createDefaultTemplateSettings()
          ),
  };

  assertTotalDocumentSizeWithinLimit(merged);

  const currentComparable = JSON.stringify(extractComparableState(existingDoc));
  const nextComparable = JSON.stringify(extractComparableState(merged));
  const isNoOp = currentComparable === nextComparable;

  return {
    mergedFields: merged,
    isNoOp,
  };
};

const parsePaginationQuery = (query = {}) => {
  const rawPage = query.page;
  const rawLimit = query.limit;

  let page = 1;
  if (rawPage !== undefined && rawPage !== "") {
    if (Array.isArray(rawPage) || typeof rawPage === "object" || !/^\d+$/.test(String(rawPage))) {
      throw new ResumeValidationError("page must be a positive integer.");
    }
    page = Number(rawPage);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new ResumeValidationError("page must be >= 1.");
    }
  }

  let limit = 20;
  if (rawLimit !== undefined && rawLimit !== "") {
    if (Array.isArray(rawLimit) || typeof rawLimit === "object" || !/^\d+$/.test(String(rawLimit))) {
      throw new ResumeValidationError("limit must be a positive integer.");
    }
    limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw new ResumeValidationError("limit must be between 1 and 50.");
    }
  }

  return { page, limit };
};

const MAX_LIST_SEARCH_LENGTH = 100;

const LIST_SORT_SPEC_MAP = Object.freeze({
  updated_desc: Object.freeze({ sort: Object.freeze({ updatedAt: -1, _id: -1 }), collation: null }),
  updated_asc: Object.freeze({ sort: Object.freeze({ updatedAt: 1, _id: 1 }), collation: null }),
  created_desc: Object.freeze({ sort: Object.freeze({ createdAt: -1, _id: -1 }), collation: null }),
  created_asc: Object.freeze({ sort: Object.freeze({ createdAt: 1, _id: 1 }), collation: null }),
  title_asc: Object.freeze({
    sort: Object.freeze({ title: 1, updatedAt: -1, _id: -1 }),
    collation: Object.freeze({ locale: "en", strength: 2 }),
  }),
  title_desc: Object.freeze({
    sort: Object.freeze({ title: -1, updatedAt: -1, _id: -1 }),
    collation: Object.freeze({ locale: "en", strength: 2 }),
  }),
});

const escapeRegexLiteral = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseListResumesQuery = (query = {}) => {
  if (!isPlainObject(query)) {
    throw new ResumeValidationError("Query parameters must be an object.");
  }

  const { page, limit } = parsePaginationQuery(query);

  let search = "";
  if (query.search !== undefined && query.search !== null) {
    if (typeof query.search !== "string") {
      throw new ResumeValidationError("search query parameter must be a string.");
    }
    if (UNSAFE_CONTROL_CHAR_REGEX.test(query.search)) {
      throw new ResumeValidationError("search query contains disallowed control characters.");
    }
    search = query.search.trim();
    if (search.length > MAX_LIST_SEARCH_LENGTH) {
      throw new ResumeValidationError(
        `search query exceeds maximum length of ${MAX_LIST_SEARCH_LENGTH} characters.`
      );
    }
  }

  let sortKey = "updated_desc";
  if (query.sort !== undefined && query.sort !== null && query.sort !== "") {
    if (typeof query.sort !== "string") {
      throw new ResumeValidationError("sort query parameter must be a string.");
    }
    const cleanSort = query.sort.trim();
    if (!Object.prototype.hasOwnProperty.call(LIST_SORT_SPEC_MAP, cleanSort)) {
      throw new ResumeValidationError(
        `Unsupported sort option "${cleanSort}". Allowed values: ${Object.keys(LIST_SORT_SPEC_MAP).join(", ")}.`
      );
    }
    sortKey = cleanSort;
  }

  return {
    page,
    limit,
    search,
    searchRegex: search ? new RegExp(escapeRegexLiteral(search), "i") : null,
    sortKey,
    sortSpec: LIST_SORT_SPEC_MAP[sortKey],
  };
};

const DUPLICATE_ALLOWED_FIELDS = new Set(["title", "expectedRevision"]);

const buildDuplicateTitle = (originalTitle, requestedTitle = null) => {
  if (typeof requestedTitle === "string" && requestedTitle.trim().length > 0) {
    return requestedTitle.trim();
  }
  const base =
    typeof originalTitle === "string" && originalTitle.trim().length > 0
      ? originalTitle.trim()
      : "Untitled Resume";
  const suffix = " (Copy)";
  const maxBaseLength = 120 - suffix.length;
  const codePoints = Array.from(base);
  const clippedBase =
    codePoints.length > maxBaseLength
      ? codePoints.slice(0, maxBaseLength).join("").trimEnd()
      : base;
  return `${clippedBase || "Untitled Resume"}${suffix}`;
};

const parseAndValidateDuplicateRequest = (body) => {
  if (body === undefined || body === null) {
    return { expectedRevision: null, requestedTitle: null };
  }
  if (!isPlainObject(body)) {
    throw new ResumeValidationError("Request body must be a JSON object.");
  }
  assertSafePayloadShape(body, "body");
  assertAllowedKeys(body, DUPLICATE_ALLOWED_FIELDS, "POST /api/resumes/:id/duplicate");

  let expectedRevision = null;
  if (body.expectedRevision !== undefined && body.expectedRevision !== null) {
    if (
      typeof body.expectedRevision !== "number" ||
      !Number.isSafeInteger(body.expectedRevision) ||
      body.expectedRevision < 1
    ) {
      throw new ResumeValidationError(
        "expectedRevision must be a positive safe integer."
      );
    }
    expectedRevision = body.expectedRevision;
  }

  let requestedTitle = null;
  if (body.title !== undefined && body.title !== null) {
    requestedTitle = normalizePlainText(body.title, {
      fieldName: "title",
      maxLength: 120,
    });
    if (!requestedTitle) {
      throw new ResumeValidationError("title cannot be blank when provided.");
    }
  }

  return { expectedRevision, requestedTitle };
};

const buildValidatedDuplicatePayload = (
  sourceDoc,
  { requestedTitle = null, now = new Date() } = {}
) => {
  const cleanSource = extractComparableState(sourceDoc || {});
  const cloneInput = {
    title: buildDuplicateTitle(cleanSource.title, requestedTitle),
    templateId: cleanSource.templateId,
    personalInfo: cleanSource.personalInfo,
    summary: cleanSource.summary,
    education: cleanSource.education,
    technicalSkills: cleanSource.technicalSkills,
    experience: cleanSource.experience,
    projects: cleanSource.projects,
    certifications: cleanSource.certifications,
    achievements: cleanSource.achievements,
    languages: cleanSource.languages,
    customSections: cleanSource.customSections,
    sectionMeta: cleanSource.sectionMeta,
    templateSettings: cleanSource.templateSettings,
  };

  return buildValidatedCreatePayload(structuredClone(cloneInput), { now });
};

module.exports = {
  MAX_DOCUMENT_BYTES,
  MAX_LIST_SEARCH_LENGTH,
  LIST_SORT_SPEC_MAP,
  ResumeValidationError,
  isPlainObject,
  isStrictObjectId,
  assertSafePayloadShape,
  validateSafeHttpUrl,
  validateOptionalEmail,
  parsePartialDate,
  buildValidatedCreatePayload,
  buildValidatedDuplicatePayload,
  buildDuplicateTitle,
  parseAndValidateDuplicateRequest,
  parseAndValidatePatchRequest,
  mergeAndValidateResumePatch,
  parsePaginationQuery,
  parseListResumesQuery,
  escapeRegexLiteral,
  toPlainCustomTitles,
};
