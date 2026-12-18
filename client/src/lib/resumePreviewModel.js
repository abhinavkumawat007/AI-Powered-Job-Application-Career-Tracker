import {
  BUILT_IN_SECTION_KEYS,
  DEFAULT_SECTION_TITLES,
  FIXED_RESUME_TEMPLATE_ID,
  createDefaultTemplateSettings,
} from "./resumeTemplateSchema.js";

export const PT_TO_PX = 96 / 72; // 1.3333... CSS px per typographic point

export const PAGE_SPECS = Object.freeze({
  A4: Object.freeze({
    key: "A4",
    label: "A4 (210 × 297 mm)",
    widthPt: 595.28,
    heightPt: 841.89,
    widthPx: 794,
    heightPx: 1123,
  }),
  LETTER: Object.freeze({
    key: "LETTER",
    label: "US Letter (8.5 × 11 in)",
    widthPt: 612,
    heightPt: 792,
    widthPx: 816,
    heightPx: 1056,
  }),
});

export const MARGIN_PRESETS_PT = Object.freeze({
  compact: Object.freeze({ top: 27, right: 27, bottom: 27, left: 27 }),
  normal: Object.freeze({ top: 36, right: 36, bottom: 36, left: 36 }),
  spacious: Object.freeze({ top: 48, right: 48, bottom: 48, left: 48 }),
});

export const HELVETICA_FALLBACK_STACK =
  '"Helvetica Neue", Helvetica, Arial, system-ui, sans-serif';

const UNSAFE_SCHEME_PREFIX_REGEX = /^(?:javascript|data|vbscript|file)\s*:/i;

function safeText(val) {
  if (typeof val !== "string") return "";
  return val.trim();
}

function safeMultilineText(val) {
  if (typeof val !== "string") return "";
  return val.replace(/\r\n/g, "\n").trim();
}

export function sanitizePreviewLink(rawUrl, explicitLabel = "") {
  const trimmed = safeText(rawUrl);
  const label = safeText(explicitLabel);

  if (!trimmed) {
    return { text: label, href: null, isClickable: false };
  }

  if (UNSAFE_SCHEME_PREFIX_REGEX.test(trimmed)) {
    return { text: label, href: null, isClickable: false };
  }

  if (/\s/.test(trimmed)) {
    return { text: label || trimmed, href: null, isClickable: false };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return { text: label, href: null, isClickable: false };
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { text: label || trimmed, href: null, isClickable: false };
    }
    if (
      !parsed.hostname ||
      !parsed.hostname.includes(".") ||
      parsed.hostname.startsWith(".") ||
      parsed.hostname.endsWith(".")
    ) {
      return { text: label || trimmed, href: null, isClickable: false };
    }
    return {
      text: label || trimmed.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/$/, ""),
      href: trimmed,
      isClickable: true,
    };
  } catch {
    return { text: label || trimmed, href: null, isClickable: false };
  }
}

export function formatPartialDateRange({
  startDate = "",
  endDate = "",
  isCurrent = false,
  currentLabel = "Present",
} = {}) {
  const start = safeText(startDate);
  let end = safeText(endDate);
  if (!end && isCurrent) {
    end = currentLabel;
  }
  if (start && end) return `${start} \u2013 ${end}`;
  if (start) return start;
  if (end) return end;
  return "";
}

export function resolvePageAndStyleSettings(rawSettings = {}) {
  const defaults = createDefaultTemplateSettings();
  const s = { ...defaults, ...(rawSettings || {}) };

  const pageSizeKey = s.pageSize === "LETTER" ? "LETTER" : "A4";
  const pageSpec = PAGE_SPECS[pageSizeKey];

  const marginKey = MARGIN_PRESETS_PT[s.marginPreset] ? s.marginPreset : "normal";
  const marginsPt = MARGIN_PRESETS_PT[marginKey];
  const marginsPx = {
    top: Math.round(marginsPt.top * PT_TO_PX),
    right: Math.round(marginsPt.right * PT_TO_PX),
    bottom: Math.round(marginsPt.bottom * PT_TO_PX),
    left: Math.round(marginsPt.left * PT_TO_PX),
  };

  const fontSizePt =
    typeof s.fontSize === "number" && Number.isFinite(s.fontSize)
      ? Math.min(12, Math.max(9.5, s.fontSize))
      : defaults.fontSize;
  const lineSpacing =
    typeof s.lineSpacing === "number" && Number.isFinite(s.lineSpacing)
      ? Math.min(1.6, Math.max(1.0, s.lineSpacing))
      : defaults.lineSpacing;
  const sectionSpacingPt =
    typeof s.sectionSpacing === "number" && Number.isFinite(s.sectionSpacing)
      ? Math.min(24, Math.max(6, s.sectionSpacing))
      : defaults.sectionSpacing;

  const usableHeightPx = Math.max(
    1,
    pageSpec.heightPx - marginsPx.top - marginsPx.bottom
  );

  return {
    templateId: FIXED_RESUME_TEMPLATE_ID,
    pageSpec,
    marginPreset: marginKey,
    marginsPt,
    marginsPx,
    usableHeightPx,
    fontFamily: "helvetica",
    fontStack: HELVETICA_FALLBACK_STACK,
    fontSizePt,
    fontSizePx: Number((fontSizePt * PT_TO_PX).toFixed(2)),
    lineSpacing,
    sectionSpacingPt,
    sectionSpacingPx: Math.round(sectionSpacingPt * PT_TO_PX),
    accentColor: "#000000",
  };
}

/**
 * Computes true Fit-to-Width scale strictly from available inner container width
 * and page width without an artificial clamp floor. Returns null on zero/invalid widths.
 */
export function computeFitScale(availableWidthPx, pageWidthPx) {
  if (
    typeof availableWidthPx !== "number" ||
    !Number.isFinite(availableWidthPx) ||
    availableWidthPx <= 0 ||
    typeof pageWidthPx !== "number" ||
    !Number.isFinite(pageWidthPx) ||
    pageWidthPx <= 0
  ) {
    return null;
  }
  return Math.min(1, availableWidthPx / pageWidthPx);
}

/**
 * Estimates page count from unscaled document flow height (excluding top/bottom margins)
 * against the usable printable height of one page. Independent of zoom level.
 */
export function calculateEstimatedPageCount(unscaledFlowHeightPx, usableHeightPx) {
  if (
    typeof unscaledFlowHeightPx !== "number" ||
    !Number.isFinite(unscaledFlowHeightPx) ||
    unscaledFlowHeightPx <= 0
  ) {
    return 1;
  }
  const usable =
    typeof usableHeightPx === "number" && usableHeightPx > 0 ? usableHeightPx : 1;
  // Small 2px tolerance avoids flipping to page 2 from subpixel font rounding
  return Math.max(1, Math.ceil((unscaledFlowHeightPx - 2) / usable));
}

function buildHeaderModel(personalInfo = {}) {
  const pi = personalInfo || {};
  const fullName = safeText(pi.fullName);
  const professionalTitle = safeText(pi.professionalTitle);

  const contactItems = [];
  const email = safeText(pi.email);
  const phone = safeText(pi.phone);
  const location = safeText(pi.location);

  if (email) contactItems.push({ kind: "text", text: email, href: null });
  if (phone) contactItems.push({ kind: "text", text: phone, href: null });
  if (location) contactItems.push({ kind: "text", text: location, href: null });

  for (const [key, fallbackLabel] of [
    ["linkedin", "LinkedIn"],
    ["github", "GitHub"],
    ["portfolio", "Portfolio"],
  ]) {
    const raw = safeText(pi[key]);
    if (raw) {
      const link = sanitizePreviewLink(raw);
      if (link.text) {
        contactItems.push({
          kind: "link",
          label: fallbackLabel,
          text: link.text,
          href: link.href,
          isClickable: link.isClickable,
        });
      }
    }
  }

  const extraLinks = Array.isArray(pi.additionalLinks) ? pi.additionalLinks : [];
  for (const item of extraLinks) {
    const link = sanitizePreviewLink(item?.url, item?.label);
    if (link.text) {
      contactItems.push({
        kind: "link",
        label: safeText(item?.label),
        text: link.text,
        href: link.href,
        isClickable: link.isClickable,
      });
    }
  }

  const hasContent = Boolean(fullName || professionalTitle || contactItems.length > 0);

  return {
    hasContent,
    fullName,
    professionalTitle,
    contactItems,
  };
}

function buildEducationSection(entries = [], heading) {
  const items = [];
  for (const e of entries) {
    const institution = safeText(e?.institution);
    const degree = safeText(e?.degree);
    const fieldOfStudy = safeText(e?.fieldOfStudy);
    const location = safeText(e?.location);
    const academicScore = safeText(e?.academicScore);
    const description = safeMultilineText(e?.description);
    const dateRange = formatPartialDateRange({
      startDate: e?.startDate,
      endDate: e?.endDate,
      isCurrent: Boolean(e?.currentlyStudying),
      currentLabel: "Present",
    });

    const hasAnyField = Boolean(
      institution ||
        degree ||
        fieldOfStudy ||
        location ||
        academicScore ||
        description ||
        safeText(e?.startDate) ||
        safeText(e?.endDate)
    );
    if (!hasAnyField) continue;

    const degreeLine = [degree, fieldOfStudy].filter(Boolean).join(" in ");
    const subParts = [degreeLine, academicScore ? `Score: ${academicScore}` : "", location].filter(
      Boolean
    );

    items.push({
      id: e.id || `edu_${items.length}`,
      primaryHeading: institution || degreeLine || "Education Entry",
      secondaryLine: institution ? subParts.join(" · ") : [academicScore ? `Score: ${academicScore}` : "", location].filter(Boolean).join(" · "),
      dateText: dateRange,
      description,
      bullets: [],
      links: [],
    });
  }

  if (items.length === 0) return null;
  return { key: "education", kind: "entries", heading, entries: items };
}

function buildTechnicalSkillsSection(groups = [], heading) {
  const items = [];
  for (const g of groups) {
    const category = safeText(g?.category);
    const skills = Array.isArray(g?.items)
      ? g.items.map((s) => safeText(s)).filter(Boolean)
      : [];
    if (!category && skills.length === 0) continue;

    items.push({
      id: g.id || `skl_${items.length}`,
      category,
      skills,
    });
  }

  if (items.length === 0) return null;
  return { key: "technicalSkills", kind: "skills", heading, groups: items };
}

function buildExperienceSection(entries = [], heading) {
  const items = [];
  for (const e of entries) {
    const organization = safeText(e?.organization);
    const role = safeText(e?.role);
    const employmentType = safeText(e?.employmentType);
    const location = safeText(e?.location);
    const bullets = Array.isArray(e?.bullets)
      ? e.bullets.map((b) => safeText(b)).filter(Boolean)
      : [];
    const dateRange = formatPartialDateRange({
      startDate: e?.startDate,
      endDate: e?.endDate,
      isCurrent: Boolean(e?.currentlyWorking),
      currentLabel: "Present",
    });

    const hasAnyField = Boolean(
      organization ||
        role ||
        employmentType ||
        location ||
        safeText(e?.startDate) ||
        safeText(e?.endDate) ||
        bullets.length > 0
    );
    if (!hasAnyField) continue;

    const titleText =
      [role, organization].filter(Boolean).join(" — ") ||
      "Experience Entry";
    const metaParts = [employmentType, location].filter(Boolean);

    items.push({
      id: e.id || `exp_${items.length}`,
      primaryHeading: titleText,
      secondaryLine: metaParts.join(" · "),
      dateText: dateRange,
      description: "",
      bullets,
      links: [],
    });
  }

  if (items.length === 0) return null;
  return { key: "experience", kind: "entries", heading, entries: items };
}

function buildProjectsSection(entries = [], heading) {
  const items = [];
  for (const e of entries) {
    const projectName = safeText(e?.projectName);
    const techs = Array.isArray(e?.technologies)
      ? e.technologies.map((t) => safeText(t)).filter(Boolean)
      : [];
    const bullets = Array.isArray(e?.bullets)
      ? e.bullets.map((b) => safeText(b)).filter(Boolean)
      : [];
    const dateRange = formatPartialDateRange({
      startDate: e?.startDate,
      endDate: e?.endDate,
    });

    const links = [];
    const repoLink = sanitizePreviewLink(e?.repositoryUrl, "Repository");
    if (safeText(e?.repositoryUrl) && repoLink.isClickable) {
      links.push(repoLink);
    } else if (safeText(e?.repositoryUrl) && !UNSAFE_SCHEME_PREFIX_REGEX.test(safeText(e?.repositoryUrl))) {
      const fallbackRepo = sanitizePreviewLink(e?.repositoryUrl);
      if (fallbackRepo.text) links.push(fallbackRepo);
    }

    const liveLink = sanitizePreviewLink(e?.liveUrl, "Live");
    if (safeText(e?.liveUrl) && liveLink.isClickable) {
      links.push(liveLink);
    } else if (safeText(e?.liveUrl) && !UNSAFE_SCHEME_PREFIX_REGEX.test(safeText(e?.liveUrl))) {
      const fallbackLive = sanitizePreviewLink(e?.liveUrl);
      if (fallbackLive.text) links.push(fallbackLive);
    }

    const hasAnyField = Boolean(
      projectName ||
        techs.length > 0 ||
        bullets.length > 0 ||
        dateRange ||
        links.length > 0
    );
    if (!hasAnyField) continue;

    items.push({
      id: e.id || `prj_${items.length}`,
      primaryHeading: projectName || "Project",
      secondaryLine: techs.length > 0 ? `Tech Stack: ${techs.join(", ")}` : "",
      dateText: dateRange,
      description: "",
      bullets,
      links,
    });
  }

  if (items.length === 0) return null;
  return { key: "projects", kind: "entries", heading, entries: items };
}

function buildCertificationsSection(entries = [], heading) {
  const items = [];
  for (const e of entries) {
    const certificationName = safeText(e?.certificationName);
    const issuer = safeText(e?.issuer);
    const credentialId = safeText(e?.credentialId);
    const issueDate = safeText(e?.issueDate);
    const expirationDate = safeText(e?.expirationDate);

    let dateText = "";
    if (issueDate && expirationDate) {
      dateText = `Issued ${issueDate} · Expires ${expirationDate}`;
    } else if (issueDate) {
      dateText = issueDate;
    } else if (expirationDate) {
      dateText = `Expires ${expirationDate}`;
    }

    const links = [];
    if (safeText(e?.credentialUrl)) {
      const link = sanitizePreviewLink(e.credentialUrl, "Verify Credential");
      if (link.isClickable) links.push(link);
      else if (link.text && !UNSAFE_SCHEME_PREFIX_REGEX.test(safeText(e.credentialUrl))) {
        links.push({ text: safeText(e.credentialUrl), href: null, isClickable: false });
      }
    }

    const hasAnyField = Boolean(
      certificationName || issuer || credentialId || dateText || links.length > 0
    );
    if (!hasAnyField) continue;

    const subParts = [issuer, credentialId ? `ID: ${credentialId}` : ""].filter(
      Boolean
    );

    items.push({
      id: e.id || `crt_${items.length}`,
      primaryHeading: certificationName || issuer || "Certification",
      secondaryLine: certificationName ? subParts.join(" · ") : credentialId ? `ID: ${credentialId}` : "",
      dateText,
      description: "",
      bullets: [],
      links,
    });
  }

  if (items.length === 0) return null;
  return { key: "certifications", kind: "entries", heading, entries: items };
}

function buildAchievementsSection(entries = [], heading) {
  const bullets = Array.isArray(entries)
    ? entries.map((e) => safeText(e?.text)).filter(Boolean)
    : [];
  if (bullets.length === 0) return null;
  return { key: "achievements", kind: "bullets", heading, bullets };
}

function buildLanguagesSection(entries = [], heading) {
  const items = [];
  for (const e of entries) {
    const name = safeText(e?.name);
    const proficiency = safeText(e?.proficiency);
    if (!name && !proficiency) continue;
    items.push({
      id: e.id || `lng_${items.length}`,
      text: [name, proficiency ? `(${proficiency})` : ""].filter(Boolean).join(" "),
    });
  }
  if (items.length === 0) return null;
  return { key: "languages", kind: "inlineList", heading, items };
}

function buildCustomSection(sec, headingOverride) {
  if (!sec) return null;
  const heading = safeText(headingOverride) || safeText(sec.title) || "Additional Information";
  const rawItems = Array.isArray(sec.items) ? sec.items : [];
  const entries = [];

  for (const item of rawItems) {
    const primary = safeText(item?.heading);
    const sub = safeText(item?.subheading);
    const dateLabel = safeText(item?.dateLabel);
    const description = safeMultilineText(item?.description);
    const bullets = Array.isArray(item?.bullets)
      ? item.bullets.map((b) => safeText(b)).filter(Boolean)
      : [];

    const hasAnyField = Boolean(
      primary || sub || dateLabel || description || bullets.length > 0
    );
    if (!hasAnyField) continue;

    entries.push({
      id: item.id || `cit_${entries.length}`,
      primaryHeading: primary || sub || "Entry",
      secondaryLine: primary ? sub : "",
      dateText: dateLabel,
      description,
      bullets,
      links: [],
    });
  }

  if (entries.length === 0) return null;
  return { key: sec.id, kind: "entries", heading, entries };
}

/**
 * Pure deterministic transformation from editable resume draft -> ordered,
 * filtered, safe, print-oriented single-column ATS preview model.
 * Never mutates input draft or triggers side effects.
 */
export function buildResumePreviewModel(draft) {
  const settings = resolvePageAndStyleSettings(draft?.templateSettings);

  if (!draft || typeof draft !== "object") {
    return {
      isEmptyDraft: true,
      settings,
      header: { hasContent: false, fullName: "", professionalTitle: "", contactItems: [] },
      sections: [],
    };
  }

  const header = buildHeaderModel(draft.personalInfo);
  const customSections = Array.isArray(draft.customSections)
    ? draft.customSections
    : [];
  const customMap = new Map(customSections.map((s) => [s.id, s]));

  const validKeys = [
    ...BUILT_IN_SECTION_KEYS,
    ...customSections.map((s) => s.id).filter(Boolean),
  ];
  const validSet = new Set(validKeys);

  const rawOrder = Array.isArray(draft.sectionMeta?.order)
    ? draft.sectionMeta.order
    : BUILT_IN_SECTION_KEYS;
  const order = [];
  const seen = new Set();
  for (const k of rawOrder) {
    if (validSet.has(k) && !seen.has(k)) {
      seen.add(k);
      order.push(k);
    }
  }
  for (const k of validKeys) {
    if (!seen.has(k)) {
      seen.add(k);
      order.push(k);
    }
  }

  const hiddenSet = new Set(
    Array.isArray(draft.sectionMeta?.hiddenSections)
      ? draft.sectionMeta.hiddenSections
      : []
  );
  const customTitles = draft.sectionMeta?.customTitles || {};

  const sections = [];
  for (const key of order) {
    if (hiddenSet.has(key)) continue;

    const heading =
      safeText(customTitles[key]) ||
      DEFAULT_SECTION_TITLES[key] ||
      key;

    let built = null;
    switch (key) {
      case "summary": {
        const text = safeMultilineText(draft.summary);
        if (text) {
          built = { key: "summary", kind: "text", heading, text };
        }
        break;
      }
      case "education":
        built = buildEducationSection(draft.education || [], heading);
        break;
      case "technicalSkills":
        built = buildTechnicalSkillsSection(draft.technicalSkills || [], heading);
        break;
      case "experience":
        built = buildExperienceSection(draft.experience || [], heading);
        break;
      case "projects":
        built = buildProjectsSection(draft.projects || [], heading);
        break;
      case "certifications":
        built = buildCertificationsSection(draft.certifications || [], heading);
        break;
      case "achievements":
        built = buildAchievementsSection(draft.achievements || [], heading);
        break;
      case "languages":
        built = buildLanguagesSection(draft.languages || [], heading);
        break;
      default:
        if (customMap.has(key)) {
          built = buildCustomSection(customMap.get(key), customTitles[key]);
        }
        break;
    }

    if (built) sections.push(built);
  }

  const isEmptyDraft = !header.hasContent && sections.length === 0;

  return {
    isEmptyDraft,
    settings,
    header,
    sections,
  };
}
