import {
  ACCENT_COLOR_OPTIONS,
  ALLOWED_TEMPLATE_IDS,
  BUILT_IN_SECTION_KEYS,
  DEFAULT_SECTION_TITLES,
  EMPLOYMENT_TYPE_OPTIONS,
  FIXED_RESUME_TEMPLATE_ID,
  FONT_FAMILY_OPTIONS,
  MARGIN_PRESET_OPTIONS,
  MAX_RESUME_PAYLOAD_BYTES,
  PAGE_SIZE_OPTIONS,
  RESERVED_SECTION_KEYS,
  RESUME_LIMITS,
  TEMPLATE_SETTING_LIMITS,
} from "./resumeTemplateSchema.js";

const ENTRY_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// eslint-disable-next-line no-control-regex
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

export function getUtf8ByteLength(value) {
  const serialized = typeof value === "string" ? value : JSON.stringify(value ?? {});
  return new TextEncoder().encode(serialized).length;
}

export function validatePartialDateString(
  raw,
  { fieldLabel = "Date", allowPresent = false, allowExpected = false } = {}
) {
  if (typeof raw !== "string") {
    return { error: `${fieldLabel} must be text.`, parsed: null };
  }
  const value = raw.trim();
  if (!value) return { error: null, parsed: null };
  if (value.length > 24) {
    return { error: `${fieldLabel} exceeds maximum length (24).`, parsed: null };
  }

  if (/^present$/i.test(value)) {
    if (!allowPresent) {
      return { error: `"Present" is not allowed for ${fieldLabel}.`, parsed: null };
    }
    return {
      error: null,
      parsed: { isPresent: true, isExpected: false, year: null, month: null },
    };
  }

  let isExpected = false;
  let core = value;
  const expMatch = value.match(/^expected\s+(.+)$/i);
  if (expMatch) {
    if (!allowExpected) {
      return {
        error: `"Expected" date format is not supported for ${fieldLabel}.`,
        parsed: null,
      };
    }
    isExpected = true;
    core = expMatch[1].trim();
  }

  let year;
  let month = null;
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
      return { error: `${fieldLabel} contains an invalid month.`, parsed: null };
    }
  } else if (my) {
    month = Number(my[1]);
    year = Number(my[2]);
    if (month < 1 || month > 12) {
      return { error: `${fieldLabel} contains an invalid month.`, parsed: null };
    }
  } else if (monthNameYear) {
    month = MONTH_NAME_MAP[monthNameYear[1].toLowerCase()] || 0;
    year = Number(monthNameYear[2]);
    if (!month) {
      return {
        error: `${fieldLabel} has unrecognized month "${monthNameYear[1]}".`,
        parsed: null,
      };
    }
  } else {
    return {
      error: `${fieldLabel} must use YYYY, YYYY-MM, MM/YYYY, or Month YYYY.`,
      parsed: null,
    };
  }

  if (year < 1950 || year > 2099) {
    return {
      error: `${fieldLabel} year (${year}) must be between 1950 and 2099.`,
      parsed: null,
    };
  }

  return {
    error: null,
    parsed: { isPresent: false, isExpected, year, month },
  };
}

function compareParsedDates(startParsed, endParsed) {
  if (!startParsed || !endParsed || endParsed.isPresent || startParsed.isPresent) {
    return 0;
  }
  const sMonth = startParsed.month ?? 1;
  const eMonth = endParsed.month ?? 12;
  return endParsed.year * 12 + eMonth - (startParsed.year * 12 + sMonth);
}

function isBeforeCurrentMonth(parsedDate, now = new Date()) {
  if (!parsedDate || parsedDate.isPresent || parsedDate.isExpected) return false;
  const currentKey = now.getUTCFullYear() * 12 + (now.getUTCMonth() + 1);
  const checkKey = parsedDate.year * 12 + (parsedDate.month ?? 12);
  return checkKey < currentKey;
}

export function validateSafeHttpUrl(raw, fieldLabel = "URL") {
  if (typeof raw !== "string") return `${fieldLabel} must be text.`;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 300) {
    return `${fieldLabel} exceeds maximum length (300).`;
  }
  if (/\s/.test(trimmed)) {
    return `${fieldLabel} must not contain spaces.`;
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return `${fieldLabel} must be a valid http:// or https:// URL.`;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return `${fieldLabel} must use http:// or https:// (unsupported "${parsed.protocol}").`;
  }
  if (parsed.username || parsed.password) {
    return `${fieldLabel} must not include embedded credentials.`;
  }
  if (
    !parsed.hostname ||
    !parsed.hostname.includes(".") ||
    parsed.hostname.startsWith(".") ||
    parsed.hostname.endsWith(".")
  ) {
    return `${fieldLabel} must include a valid domain hostname.`;
  }
  return null;
}

function checkPlainText(raw, { label, maxLength, preserveNewlines = false }) {
  if (typeof raw !== "string") return `${label} must be text.`;
  if (UNSAFE_CONTROL_CHAR_REGEX.test(raw)) {
    return `${label} contains disallowed control characters.`;
  }
  const normalized = preserveNewlines
    ? raw.replace(/\r\n/g, "\n").trim()
    : raw.replace(/\r\n/g, "\n").replace(/[\r\n]+/g, " ").trim();
  if (normalized.length > maxLength) {
    return `${label} exceeds maximum length (${maxLength} characters).`;
  }
  return null;
}

function recordError(errors, sectionKey, path, message, meta) {
  if (!message) return;
  errors[path] = message;
  if (!meta.firstInvalidSection) {
    meta.firstInvalidSection = sectionKey;
    meta.firstErrorMessage = message;
  }
}

export function validateTemplateSettings(rawSettings = {}) {
  const errors = {};
  if (!rawSettings || typeof rawSettings !== "object" || Array.isArray(rawSettings)) {
    errors["templateSettings"] = "Design settings must be an object.";
    return errors;
  }

  if (
    rawSettings.pageSize !== undefined &&
    (typeof rawSettings.pageSize !== "string" ||
      !PAGE_SIZE_OPTIONS.includes(rawSettings.pageSize))
  ) {
    errors["templateSettings.pageSize"] = `Unsupported page size "${String(
      rawSettings.pageSize
    )}". Use ${PAGE_SIZE_OPTIONS.join(" or ")}.`;
  }

  if (
    rawSettings.fontFamily !== undefined &&
    (typeof rawSettings.fontFamily !== "string" ||
      !FONT_FAMILY_OPTIONS.includes(rawSettings.fontFamily))
  ) {
    errors["templateSettings.fontFamily"] = `Unsupported font family "${String(
      rawSettings.fontFamily
    )}". Only Helvetica is supported.`;
  }

  if (
    rawSettings.marginPreset !== undefined &&
    (typeof rawSettings.marginPreset !== "string" ||
      !MARGIN_PRESET_OPTIONS.includes(rawSettings.marginPreset))
  ) {
    errors["templateSettings.marginPreset"] = `Unsupported margin preset "${String(
      rawSettings.marginPreset
    )}".`;
  }

  if (
    rawSettings.accentColor !== undefined &&
    (typeof rawSettings.accentColor !== "string" ||
      !ACCENT_COLOR_OPTIONS.includes(rawSettings.accentColor))
  ) {
    errors["templateSettings.accentColor"] =
      "Resume template uses monochrome black (#000000) text only.";
  }

  const checkNumeric = (field, label) => {
    const val = rawSettings[field];
    if (val === undefined) return;
    const { min, max } = TEMPLATE_SETTING_LIMITS[field];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      errors[`templateSettings.${field}`] = `${label} must be a valid finite number.`;
      return;
    }
    if (val < min || val > max) {
      errors[`templateSettings.${field}`] = `${label} must be between ${min} and ${max}.`;
    }
  };

  checkNumeric("fontSize", "Font size");
  checkNumeric("lineSpacing", "Line spacing");
  checkNumeric("sectionSpacing", "Section spacing");

  return errors;
}

export function validateResumeDraft(draft = {}, { now = new Date(), patchPayload = null } = {}) {
  const errors = {};
  const meta = { firstInvalidSection: null, firstErrorMessage: null };

  // Title & templateId
  const titleErr = checkPlainText(draft.title ?? "", {
    label: "Resume title",
    maxLength: RESUME_LIMITS.title,
  });
  recordError(errors, "personalInfo", "title", titleErr, meta);

  const templateId = draft.templateId || FIXED_RESUME_TEMPLATE_ID;
  const templateList = ALLOWED_TEMPLATE_IDS || [FIXED_RESUME_TEMPLATE_ID];
  if (!templateList.includes(templateId)) {
    recordError(
      errors,
      "personalInfo",
      "templateId",
      `Unsupported template "${templateId}".`,
      meta
    );
  }

  // Personal Info
  const pi = draft.personalInfo || {};
  const piFields = [
    ["fullName", "Full name", RESUME_LIMITS.personalInfo.fullName],
    ["professionalTitle", "Professional title", RESUME_LIMITS.personalInfo.professionalTitle],
    ["phone", "Phone", RESUME_LIMITS.personalInfo.phone],
    ["location", "Location", RESUME_LIMITS.personalInfo.location],
  ];
  for (const [key, label, maxLen] of piFields) {
    const err = checkPlainText(pi[key] ?? "", { label, maxLength: maxLen });
    recordError(errors, "personalInfo", `personalInfo.${key}`, err, meta);
  }

  const emailVal = (pi.email ?? "").trim();
  if (emailVal) {
    if (emailVal.length > RESUME_LIMITS.personalInfo.email) {
      recordError(
        errors,
        "personalInfo",
        "personalInfo.email",
        `Email exceeds ${RESUME_LIMITS.personalInfo.email} characters.`,
        meta
      );
    } else if (emailVal.includes("<") || emailVal.includes(">") || !EMAIL_REGEX.test(emailVal)) {
      recordError(
        errors,
        "personalInfo",
        "personalInfo.email",
        "Enter a valid email address.",
        meta
      );
    }
  }

  for (const [key, label] of [
    ["linkedin", "LinkedIn URL"],
    ["github", "GitHub URL"],
    ["portfolio", "Portfolio URL"],
  ]) {
    recordError(
      errors,
      "personalInfo",
      `personalInfo.${key}`,
      validateSafeHttpUrl(pi[key] ?? "", label),
      meta
    );
  }

  const links = Array.isArray(pi.additionalLinks) ? pi.additionalLinks : [];
  if (links.length > RESUME_LIMITS.personalInfo.additionalLinks) {
    recordError(
      errors,
      "personalInfo",
      "personalInfo.additionalLinks",
      `At most ${RESUME_LIMITS.personalInfo.additionalLinks} additional links are allowed.`,
      meta
    );
  }
  const seenLinkIds = new Set();
  links.forEach((lnk, i) => {
    if (!lnk?.id || !ENTRY_ID_REGEX.test(lnk.id) || seenLinkIds.has(lnk.id)) {
      recordError(
        errors,
        "personalInfo",
        `personalInfo.additionalLinks.${i}.id`,
        "Duplicate or invalid link identifier.",
        meta
      );
    }
    if (lnk?.id) seenLinkIds.add(lnk.id);
    recordError(
      errors,
      "personalInfo",
      `personalInfo.additionalLinks.${i}.label`,
      checkPlainText(lnk?.label ?? "", {
        label: "Link label",
        maxLength: RESUME_LIMITS.personalInfo.linkLabel,
      }),
      meta
    );
    recordError(
      errors,
      "personalInfo",
      `personalInfo.additionalLinks.${i}.url`,
      validateSafeHttpUrl(lnk?.url ?? "", `Additional link #${i + 1} URL`),
      meta
    );
  });

  // Summary
  recordError(
    errors,
    "summary",
    "summary",
    checkPlainText(draft.summary ?? "", {
      label: "Professional summary",
      maxLength: RESUME_LIMITS.summary,
      preserveNewlines: true,
    }),
    meta
  );

  // Education
  const eduList = Array.isArray(draft.education) ? draft.education : [];
  if (eduList.length > RESUME_LIMITS.education.maxEntries) {
    recordError(
      errors,
      "education",
      "education",
      `At most ${RESUME_LIMITS.education.maxEntries} education entries are allowed.`,
      meta
    );
  }
  const seenEduIds = new Set();
  eduList.forEach((edu, i) => {
    if (!edu?.id || !ENTRY_ID_REGEX.test(edu.id) || seenEduIds.has(edu.id)) {
      recordError(errors, "education", `education.${i}.id`, "Duplicate or invalid education ID.", meta);
    }
    if (edu?.id) seenEduIds.add(edu.id);

    for (const [f, lbl, maxL, nl] of [
      ["institution", "Institution", RESUME_LIMITS.education.institution, false],
      ["degree", "Degree", RESUME_LIMITS.education.degree, false],
      ["fieldOfStudy", "Field of study", RESUME_LIMITS.education.fieldOfStudy, false],
      ["location", "Location", RESUME_LIMITS.education.location, false],
      ["academicScore", "Grade / CGPA", RESUME_LIMITS.education.academicScore, false],
      ["description", "Description", RESUME_LIMITS.education.description, true],
    ]) {
      recordError(
        errors,
        "education",
        `education.${i}.${f}`,
        checkPlainText(edu?.[f] ?? "", { label: lbl, maxLength: maxL, preserveNewlines: nl }),
        meta
      );
    }

    const startRes = validatePartialDateString(edu?.startDate ?? "", {
      fieldLabel: "Start date",
      allowPresent: false,
      allowExpected: false,
    });
    const endRes = validatePartialDateString(edu?.endDate ?? "", {
      fieldLabel: "End date",
      allowPresent: true,
      allowExpected: true,
    });
    recordError(errors, "education", `education.${i}.startDate`, startRes.error, meta);
    recordError(errors, "education", `education.${i}.endDate`, endRes.error, meta);

    const studying = Boolean(edu?.currentlyStudying);
    if (endRes.parsed?.isPresent && !studying) {
      recordError(
        errors,
        "education",
        `education.${i}.endDate`,
        'End date "Present" requires Currently studying to be checked.',
        meta
      );
    }
    if (
      studying &&
      endRes.parsed &&
      !endRes.parsed.isPresent &&
      !endRes.parsed.isExpected &&
      isBeforeCurrentMonth(endRes.parsed, now)
    ) {
      recordError(
        errors,
        "education",
        `education.${i}.endDate`,
        "Currently studying cannot pair with a past completed end date.",
        meta
      );
    }
    if (
      startRes.parsed &&
      endRes.parsed &&
      compareParsedDates(startRes.parsed, endRes.parsed) < 0
    ) {
      recordError(
        errors,
        "education",
        `education.${i}.endDate`,
        "End date cannot be earlier than start date.",
        meta
      );
    }
  });

  // Technical Skills
  const skillGroups = Array.isArray(draft.technicalSkills) ? draft.technicalSkills : [];
  if (skillGroups.length > RESUME_LIMITS.technicalSkills.maxGroups) {
    recordError(
      errors,
      "technicalSkills",
      "technicalSkills",
      `At most ${RESUME_LIMITS.technicalSkills.maxGroups} skill categories are allowed.`,
      meta
    );
  }
  const seenSkillIds = new Set();
  skillGroups.forEach((grp, i) => {
    if (!grp?.id || !ENTRY_ID_REGEX.test(grp.id) || seenSkillIds.has(grp.id)) {
      recordError(
        errors,
        "technicalSkills",
        `technicalSkills.${i}.id`,
        "Duplicate or invalid skill category ID.",
        meta
      );
    }
    if (grp?.id) seenSkillIds.add(grp.id);
    recordError(
      errors,
      "technicalSkills",
      `technicalSkills.${i}.category`,
      checkPlainText(grp?.category ?? "", {
        label: "Category name",
        maxLength: RESUME_LIMITS.technicalSkills.category,
      }),
      meta
    );
    const items = Array.isArray(grp?.items) ? grp.items : [];
    if (items.length > RESUME_LIMITS.technicalSkills.maxItems) {
      recordError(
        errors,
        "technicalSkills",
        `technicalSkills.${i}.items`,
        `At most ${RESUME_LIMITS.technicalSkills.maxItems} skills per category.`,
        meta
      );
    }
    items.forEach((item, j) => {
      recordError(
        errors,
        "technicalSkills",
        `technicalSkills.${i}.items.${j}`,
        checkPlainText(item ?? "", {
          label: "Skill item",
          maxLength: RESUME_LIMITS.technicalSkills.item,
        }),
        meta
      );
    });
  });

  // Experience
  const expList = Array.isArray(draft.experience) ? draft.experience : [];
  if (expList.length > RESUME_LIMITS.experience.maxEntries) {
    recordError(
      errors,
      "experience",
      "experience",
      `At most ${RESUME_LIMITS.experience.maxEntries} experience entries are allowed.`,
      meta
    );
  }
  const seenExpIds = new Set();
  expList.forEach((exp, i) => {
    if (!exp?.id || !ENTRY_ID_REGEX.test(exp.id) || seenExpIds.has(exp.id)) {
      recordError(errors, "experience", `experience.${i}.id`, "Duplicate or invalid experience ID.", meta);
    }
    if (exp?.id) seenExpIds.add(exp.id);
    for (const [f, lbl, maxL] of [
      ["organization", "Organization", RESUME_LIMITS.experience.organization],
      ["role", "Role", RESUME_LIMITS.experience.role],
      ["location", "Location", RESUME_LIMITS.experience.location],
    ]) {
      recordError(
        errors,
        "experience",
        `experience.${i}.${f}`,
        checkPlainText(exp?.[f] ?? "", { label: lbl, maxLength: maxL }),
        meta
      );
    }
    if (exp?.employmentType && !EMPLOYMENT_TYPE_OPTIONS.includes(exp.employmentType)) {
      recordError(
        errors,
        "experience",
        `experience.${i}.employmentType`,
        "Unsupported employment type.",
        meta
      );
    }
    const startRes = validatePartialDateString(exp?.startDate ?? "", {
      fieldLabel: "Start date",
      allowPresent: false,
      allowExpected: false,
    });
    const endRes = validatePartialDateString(exp?.endDate ?? "", {
      fieldLabel: "End date",
      allowPresent: true,
      allowExpected: false,
    });
    recordError(errors, "experience", `experience.${i}.startDate`, startRes.error, meta);
    recordError(errors, "experience", `experience.${i}.endDate`, endRes.error, meta);

    const working = Boolean(exp?.currentlyWorking);
    if (working && (exp?.endDate ?? "").trim() && !endRes.parsed?.isPresent) {
      recordError(
        errors,
        "experience",
        `experience.${i}.endDate`,
        'End date must be blank or "Present" when Currently working is checked.',
        meta
      );
    }
    if (!working && endRes.parsed?.isPresent) {
      recordError(
        errors,
        "experience",
        `experience.${i}.endDate`,
        'End date "Present" requires Currently working to be checked.',
        meta
      );
    }
    if (
      startRes.parsed &&
      endRes.parsed &&
      compareParsedDates(startRes.parsed, endRes.parsed) < 0
    ) {
      recordError(
        errors,
        "experience",
        `experience.${i}.endDate`,
        "End date cannot be earlier than start date.",
        meta
      );
    }
    const bullets = Array.isArray(exp?.bullets) ? exp.bullets : [];
    if (bullets.length > RESUME_LIMITS.experience.maxBullets) {
      recordError(
        errors,
        "experience",
        `experience.${i}.bullets`,
        `At most ${RESUME_LIMITS.experience.maxBullets} bullets per role.`,
        meta
      );
    }
    bullets.forEach((b, j) => {
      recordError(
        errors,
        "experience",
        `experience.${i}.bullets.${j}`,
        checkPlainText(b ?? "", {
          label: `Bullet #${j + 1}`,
          maxLength: RESUME_LIMITS.experience.bullet,
        }),
        meta
      );
    });
  });

  // Projects
  const projList = Array.isArray(draft.projects) ? draft.projects : [];
  if (projList.length > RESUME_LIMITS.projects.maxEntries) {
    recordError(
      errors,
      "projects",
      "projects",
      `At most ${RESUME_LIMITS.projects.maxEntries} projects are allowed.`,
      meta
    );
  }
  const seenProjIds = new Set();
  projList.forEach((prj, i) => {
    if (!prj?.id || !ENTRY_ID_REGEX.test(prj.id) || seenProjIds.has(prj.id)) {
      recordError(errors, "projects", `projects.${i}.id`, "Duplicate or invalid project ID.", meta);
    }
    if (prj?.id) seenProjIds.add(prj.id);
    recordError(
      errors,
      "projects",
      `projects.${i}.projectName`,
      checkPlainText(prj?.projectName ?? "", {
        label: "Project name",
        maxLength: RESUME_LIMITS.projects.projectName,
      }),
      meta
    );
    const techs = Array.isArray(prj?.technologies) ? prj.technologies : [];
    if (techs.length > RESUME_LIMITS.projects.maxTechnologies) {
      recordError(
        errors,
        "projects",
        `projects.${i}.technologies`,
        `At most ${RESUME_LIMITS.projects.maxTechnologies} technologies per project.`,
        meta
      );
    }
    techs.forEach((t, j) => {
      recordError(
        errors,
        "projects",
        `projects.${i}.technologies.${j}`,
        checkPlainText(t ?? "", {
          label: "Technology",
          maxLength: RESUME_LIMITS.projects.technology,
        }),
        meta
      );
    });

    const startRes = validatePartialDateString(prj?.startDate ?? "", {
      fieldLabel: "Start date",
      allowPresent: false,
      allowExpected: false,
    });
    const endRes = validatePartialDateString(prj?.endDate ?? "", {
      fieldLabel: "End date",
      allowPresent: true,
      allowExpected: false,
    });
    recordError(errors, "projects", `projects.${i}.startDate`, startRes.error, meta);
    recordError(errors, "projects", `projects.${i}.endDate`, endRes.error, meta);
    if (
      startRes.parsed &&
      endRes.parsed &&
      compareParsedDates(startRes.parsed, endRes.parsed) < 0
    ) {
      recordError(
        errors,
        "projects",
        `projects.${i}.endDate`,
        "End date cannot be earlier than start date.",
        meta
      );
    }
    recordError(
      errors,
      "projects",
      `projects.${i}.repositoryUrl`,
      validateSafeHttpUrl(prj?.repositoryUrl ?? "", "Repository URL"),
      meta
    );
    recordError(
      errors,
      "projects",
      `projects.${i}.liveUrl`,
      validateSafeHttpUrl(prj?.liveUrl ?? "", "Live URL"),
      meta
    );

    const bullets = Array.isArray(prj?.bullets) ? prj.bullets : [];
    if (bullets.length > RESUME_LIMITS.projects.maxBullets) {
      recordError(
        errors,
        "projects",
        `projects.${i}.bullets`,
        `At most ${RESUME_LIMITS.projects.maxBullets} bullets per project.`,
        meta
      );
    }
    bullets.forEach((b, j) => {
      recordError(
        errors,
        "projects",
        `projects.${i}.bullets.${j}`,
        checkPlainText(b ?? "", {
          label: `Bullet #${j + 1}`,
          maxLength: RESUME_LIMITS.projects.bullet,
        }),
        meta
      );
    });
  });

  // Certifications
  const certList = Array.isArray(draft.certifications) ? draft.certifications : [];
  if (certList.length > RESUME_LIMITS.certifications.maxEntries) {
    recordError(
      errors,
      "certifications",
      "certifications",
      `At most ${RESUME_LIMITS.certifications.maxEntries} certifications are allowed.`,
      meta
    );
  }
  const seenCertIds = new Set();
  certList.forEach((cert, i) => {
    if (!cert?.id || !ENTRY_ID_REGEX.test(cert.id) || seenCertIds.has(cert.id)) {
      recordError(
        errors,
        "certifications",
        `certifications.${i}.id`,
        "Duplicate or invalid certification ID.",
        meta
      );
    }
    if (cert?.id) seenCertIds.add(cert.id);
    recordError(
      errors,
      "certifications",
      `certifications.${i}.certificationName`,
      checkPlainText(cert?.certificationName ?? "", {
        label: "Certification name",
        maxLength: RESUME_LIMITS.certifications.certificationName,
      }),
      meta
    );
    recordError(
      errors,
      "certifications",
      `certifications.${i}.issuer`,
      checkPlainText(cert?.issuer ?? "", {
        label: "Issuer",
        maxLength: RESUME_LIMITS.certifications.issuer,
      }),
      meta
    );
    recordError(
      errors,
      "certifications",
      `certifications.${i}.credentialId`,
      checkPlainText(cert?.credentialId ?? "", {
        label: "Credential ID",
        maxLength: RESUME_LIMITS.certifications.credentialId,
      }),
      meta
    );
    const issueRes = validatePartialDateString(cert?.issueDate ?? "", {
      fieldLabel: "Issue date",
      allowPresent: false,
      allowExpected: false,
    });
    const expRes = validatePartialDateString(cert?.expirationDate ?? "", {
      fieldLabel: "Expiration date",
      allowPresent: false,
      allowExpected: true,
    });
    recordError(errors, "certifications", `certifications.${i}.issueDate`, issueRes.error, meta);
    recordError(
      errors,
      "certifications",
      `certifications.${i}.expirationDate`,
      expRes.error,
      meta
    );
    if (
      issueRes.parsed &&
      expRes.parsed &&
      compareParsedDates(issueRes.parsed, expRes.parsed) < 0
    ) {
      recordError(
        errors,
        "certifications",
        `certifications.${i}.expirationDate`,
        "Expiration date cannot be earlier than issue date.",
        meta
      );
    }
    recordError(
      errors,
      "certifications",
      `certifications.${i}.credentialUrl`,
      validateSafeHttpUrl(cert?.credentialUrl ?? "", "Credential URL"),
      meta
    );
  });

  // Achievements
  const achList = Array.isArray(draft.achievements) ? draft.achievements : [];
  if (achList.length > RESUME_LIMITS.achievements.maxEntries) {
    recordError(
      errors,
      "achievements",
      "achievements",
      `At most ${RESUME_LIMITS.achievements.maxEntries} achievements are allowed.`,
      meta
    );
  }
  const seenAchIds = new Set();
  achList.forEach((ach, i) => {
    if (!ach?.id || !ENTRY_ID_REGEX.test(ach.id) || seenAchIds.has(ach.id)) {
      recordError(errors, "achievements", `achievements.${i}.id`, "Duplicate or invalid achievement ID.", meta);
    }
    if (ach?.id) seenAchIds.add(ach.id);
    recordError(
      errors,
      "achievements",
      `achievements.${i}.text`,
      checkPlainText(ach?.text ?? "", {
        label: "Achievement",
        maxLength: RESUME_LIMITS.achievements.text,
      }),
      meta
    );
  });

  // Languages
  const langList = Array.isArray(draft.languages) ? draft.languages : [];
  if (langList.length > RESUME_LIMITS.languages.maxEntries) {
    recordError(
      errors,
      "languages",
      "languages",
      `At most ${RESUME_LIMITS.languages.maxEntries} languages are allowed.`,
      meta
    );
  }
  const seenLangIds = new Set();
  langList.forEach((lng, i) => {
    if (!lng?.id || !ENTRY_ID_REGEX.test(lng.id) || seenLangIds.has(lng.id)) {
      recordError(errors, "languages", `languages.${i}.id`, "Duplicate or invalid language ID.", meta);
    }
    if (lng?.id) seenLangIds.add(lng.id);
    recordError(
      errors,
      "languages",
      `languages.${i}.name`,
      checkPlainText(lng?.name ?? "", {
        label: "Language",
        maxLength: RESUME_LIMITS.languages.name,
      }),
      meta
    );
    recordError(
      errors,
      "languages",
      `languages.${i}.proficiency`,
      checkPlainText(lng?.proficiency ?? "", {
        label: "Proficiency",
        maxLength: RESUME_LIMITS.languages.proficiency,
      }),
      meta
    );
  });

  // Custom Sections
  const customList = Array.isArray(draft.customSections) ? draft.customSections : [];
  if (customList.length > RESUME_LIMITS.customSections.maxSections) {
    recordError(
      errors,
      customList[0]?.id || "summary",
      "customSections",
      `At most ${RESUME_LIMITS.customSections.maxSections} custom sections are allowed.`,
      meta
    );
  }
  const seenCustomIds = new Set();
  customList.forEach((sec, i) => {
    const secKey = sec?.id || "summary";
    if (!sec?.id || !ENTRY_ID_REGEX.test(sec.id) || seenCustomIds.has(sec.id)) {
      recordError(errors, secKey, `customSections.${i}.id`, "Duplicate or invalid custom section ID.", meta);
    } else if (RESERVED_SECTION_KEYS.has(sec.id.toLowerCase())) {
      recordError(
        errors,
        secKey,
        `customSections.${i}.id`,
        `Custom section ID "${sec.id}" cannot collide with a built-in section key.`,
        meta
      );
    }
    if (sec?.id) seenCustomIds.add(sec.id);

    recordError(
      errors,
      secKey,
      `customSections.${i}.title`,
      checkPlainText(sec?.title ?? "", {
        label: "Custom section title",
        maxLength: RESUME_LIMITS.customSections.title,
      }),
      meta
    );

    const items = Array.isArray(sec?.items) ? sec.items : [];
    if (items.length > RESUME_LIMITS.customSections.maxItems) {
      recordError(
        errors,
        secKey,
        `customSections.${i}.items`,
        `At most ${RESUME_LIMITS.customSections.maxItems} items in custom section.`,
        meta
      );
    }
    const seenItemIds = new Set();
    items.forEach((item, j) => {
      if (!item?.id || !ENTRY_ID_REGEX.test(item.id) || seenItemIds.has(item.id)) {
        recordError(
          errors,
          secKey,
          `customSections.${i}.items.${j}.id`,
          "Duplicate or invalid custom item ID.",
          meta
        );
      }
      if (item?.id) seenItemIds.add(item.id);
      for (const [f, lbl, maxL, nl] of [
        ["heading", "Heading", RESUME_LIMITS.customSections.heading, false],
        ["subheading", "Subheading", RESUME_LIMITS.customSections.subheading, false],
        ["dateLabel", "Date / period", RESUME_LIMITS.customSections.dateLabel, false],
        ["description", "Description", RESUME_LIMITS.customSections.description, true],
      ]) {
        recordError(
          errors,
          secKey,
          `customSections.${i}.items.${j}.${f}`,
          checkPlainText(item?.[f] ?? "", { label: lbl, maxLength: maxL, preserveNewlines: nl }),
          meta
        );
      }
      const bullets = Array.isArray(item?.bullets) ? item.bullets : [];
      if (bullets.length > RESUME_LIMITS.customSections.maxBullets) {
        recordError(
          errors,
          secKey,
          `customSections.${i}.items.${j}.bullets`,
          `At most ${RESUME_LIMITS.customSections.maxBullets} bullets per custom item.`,
          meta
        );
      }
      bullets.forEach((b, k) => {
        recordError(
          errors,
          secKey,
          `customSections.${i}.items.${j}.bullets.${k}`,
          checkPlainText(b ?? "", {
            label: `Bullet #${k + 1}`,
            maxLength: RESUME_LIMITS.customSections.bullet,
          }),
          meta
        );
      });
    });
  });

  // sectionMeta validation
  const validKeys = [...BUILT_IN_SECTION_KEYS, ...customList.map((s) => s.id).filter(Boolean)];
  const validKeySet = new Set(validKeys);
  const sMeta = draft.sectionMeta || {};
  const order = Array.isArray(sMeta.order) ? sMeta.order : [];
  const seenOrder = new Set();
  for (const k of order) {
    if (!validKeySet.has(k) || seenOrder.has(k)) {
      recordError(
        errors,
        validKeySet.has(k) ? k : "personalInfo",
        "sectionMeta.order",
        `Invalid or duplicate section order key "${k}".`,
        meta
      );
      break;
    }
    seenOrder.add(k);
  }
  if (!errors["sectionMeta.order"]) {
    for (const activeKey of validKeys) {
      if (!seenOrder.has(activeKey)) {
        recordError(
          errors,
          activeKey,
          "sectionMeta.order",
          `Section order is missing "${DEFAULT_SECTION_TITLES[activeKey] || activeKey}".`,
          meta
        );
        break;
      }
    }
  }

  const hidden = Array.isArray(sMeta.hiddenSections) ? sMeta.hiddenSections : [];
  const seenHidden = new Set();
  for (const k of hidden) {
    if (!validKeySet.has(k) || seenHidden.has(k)) {
      recordError(
        errors,
        "personalInfo",
        "sectionMeta.hiddenSections",
        `Invalid or duplicate hidden section "${k}".`,
        meta
      );
      break;
    }
    seenHidden.add(k);
  }

  const customTitles = sMeta.customTitles || {};
  for (const [k, val] of Object.entries(customTitles)) {
    if (!validKeySet.has(k)) {
      recordError(
        errors,
        "personalInfo",
        `sectionMeta.customTitles.${k}`,
        `Unsupported custom title section "${k}".`,
        meta
      );
      continue;
    }
    if (val !== null && val !== undefined) {
      recordError(
        errors,
        k,
        `sectionMeta.customTitles.${k}`,
        checkPlainText(val, {
          label: "Custom section title",
          maxLength: RESUME_LIMITS.customTitle,
        }),
        meta
      );
    }
  }

  // templateSettings validation
  const tsErrors = validateTemplateSettings(draft.templateSettings);
  for (const [errPath, errMsg] of Object.entries(tsErrors)) {
    recordError(errors, "design", errPath, errMsg, meta);
  }

  // Aggregate UTF-8 size enforcement on both complete draft & outgoing PATCH
  const draftBytes = getUtf8ByteLength(draft);
  if (draftBytes > MAX_RESUME_PAYLOAD_BYTES) {
    recordError(
      errors,
      meta.firstInvalidSection || "personalInfo",
      "payloadSize",
      `Resume content (${Math.ceil(draftBytes / 1024)} KB) exceeds the 256 KB limit.`,
      meta
    );
  }
  if (patchPayload) {
    const patchBytes = getUtf8ByteLength(patchPayload);
    if (patchBytes > MAX_RESUME_PAYLOAD_BYTES) {
      recordError(
        errors,
        meta.firstInvalidSection || "personalInfo",
        "payloadSize",
        `Pending update (${Math.ceil(patchBytes / 1024)} KB) exceeds the 256 KB limit.`,
        meta
      );
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    firstInvalidSection: meta.firstInvalidSection,
    firstErrorMessage: meta.firstErrorMessage,
  };
}

/**
 * Infers a best-effort section key from backend validation error messages so the UI
 * can focus or scroll to the relevant section when the server rejects a payload.
 */
export function inferSectionFromServerError(message = "", customSections = []) {
  const text = String(message || "");
  const sectionCandidates = [
    ["personalInfo", /^personalInfo\./i],
    ["summary", /^summary\b/i],
    ["education", /^education(?:\[|\.|\b)/i],
    ["technicalSkills", /^technicalSkills(?:\[|\.|\b)/i],
    ["experience", /^experience(?:\[|\.|\b)/i],
    ["projects", /^projects(?:\[|\.|\b)/i],
    ["certifications", /^certifications(?:\[|\.|\b)/i],
    ["achievements", /^achievements(?:\[|\.|\b)/i],
    ["languages", /^languages(?:\[|\.|\b)/i],
    ["design", /^templateSettings(?:\.|\b)|^Unsupported (?:pageSize|fontFamily|marginPreset|accentColor)/i],
  ];
  for (const [key, rx] of sectionCandidates) {
    if (rx.test(text)) return key;
  }
  const customMatch = text.match(/^customSections\[(\d+)\]/i);
  if (customMatch && customSections[Number(customMatch[1])]?.id) {
    return customSections[Number(customMatch[1])].id;
  }
  return null;
}
