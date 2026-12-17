const {
  CATEGORY_META,
  REQ_STATUS,
  roundTwo,
} = require("./jobMatchConfig");
const { extractSkills } = require("../../utils/skillUtils");
const {
  INTERNSHIP_OR_TRAINEE_REGEX,
  FREELANCE_OR_CONTRACT_REGEX,
  stripBulletPrefix,
  isTechStackLine,
  isRealContributionSentence,
  entryHasRealContributionSentence,
} = require("../resumeQuality/resumeContentParser");

const MONTH_MAP = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

const MONTH_PAT = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const PRESENT_PAT = "(?:present|current|ongoing|now|till\\s+date|to\\s+date)";

const RESEARCH_ROLE_REGEX =
  /\b(?:research\s+(?:scientist|associate|fellow|assistant|engineer)|postdoc|phd\s+research)\b/i;

const GENERIC_CONTRIBUTION_REGEX =
  /\b(?:built|developed|implemented|engineered|architected|designed|deployed|automated|resolved|optimized|tested|maintained|delivered|researched)\b/i;

const TECH_DOMAIN_CUE_REGEX =
  /\b(?:software|api|rest|backend|frontend|full[- ]?stack|database|schema|cloud|microservice|pipeline|ml|machine\s+learning|data|analytics|devops|testing|qa|firmware|embedded|mobile|web)\b/i;

const toMonthIndex = (year, monthZeroBased) => year * 12 + monthZeroBased;

/**
 * Merges overlapping [startIdx, endIdx] inclusive month intervals so concurrent roles
 * are never double-counted in duration calculations.
 */
const mergeIntervals = (intervals = []) => {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [[sorted[0][0], sorted[0][1]]];

  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    const last = merged[merged.length - 1];
    if (s <= last[1] + 1) {
      last[1] = Math.max(last[1], e);
    } else {
      merged.push([s, e]);
    }
  }
  return merged;
};

const sumIntervalsMonths = (intervals = []) =>
  mergeIntervals(intervals).reduce((sum, [s, e]) => sum + Math.max(0, e - s + 1), 0);

/**
 * Parses an entry's date interval while tracking year-only ambiguity, future clamping,
 * and missing dates without ever inventing months or counting graduation years.
 */
const parseEntryInterval = (text, now) => {
  const curMonthIdx = toMonthIndex(now.getUTCFullYear(), now.getUTCMonth());

  // 1. Month YYYY - Month YYYY / Present
  const monthRange = new RegExp(
    `\\b(${MONTH_PAT})\\s+((?:19|20)\\d{2})\\s*[-–—to]+\\s*(?:(${PRESENT_PAT})|(${MONTH_PAT})\\s+((?:19|20)\\d{2}))\\b`,
    "i"
  );
  const m1 = text.match(monthRange);
  if (m1) {
    const sy = Number(m1[2]);
    const sm = MONTH_MAP[m1[1].toLowerCase()] ?? 0;
    const startIdx = toMonthIndex(sy, sm);

    let endIdx;
    if (m1[3]) {
      endIdx = curMonthIdx;
    } else {
      const ey = Number(m1[5]);
      const em = MONTH_MAP[m1[4].toLowerCase()] ?? 11;
      endIdx = Math.min(curMonthIdx, toMonthIndex(ey, em));
    }

    if (startIdx > curMonthIdx || endIdx < startIdx) {
      return { kind: "future_or_empty", minMonths: 0, maxMonths: 0, intervalsMin: [], intervalsMax: [] };
    }
    const len = endIdx - startIdx + 1;
    return { kind: "exact", minMonths: len, maxMonths: len, intervalsMin: [[startIdx, endIdx]], intervalsMax: [[startIdx, endIdx]] };
  }

  // 2. MM/YYYY - MM/YYYY / Present
  const numRange = new RegExp(
    `\\b(0?[1-9]|1[0-2])\\/((?:19|20)\\d{2})\\s*[-–—to]+\\s*(?:(${PRESENT_PAT})|(0?[1-9]|1[0-2])\\/((?:19|20)\\d{2}))\\b`,
    "i"
  );
  const m2 = text.match(numRange);
  if (m2) {
    const startIdx = toMonthIndex(Number(m2[2]), Number(m2[1]) - 1);
    const endIdx = m2[3]
      ? curMonthIdx
      : Math.min(curMonthIdx, toMonthIndex(Number(m2[5]), Number(m2[4]) - 1));
    if (startIdx > curMonthIdx || endIdx < startIdx) {
      return { kind: "future_or_empty", minMonths: 0, maxMonths: 0, intervalsMin: [], intervalsMax: [] };
    }
    const len = endIdx - startIdx + 1;
    return { kind: "exact", minMonths: len, maxMonths: len, intervalsMin: [[startIdx, endIdx]], intervalsMax: [[startIdx, endIdx]] };
  }

  // 3. Year-only range: 2022 - 2024 or 2023 - Present (disclose uncertainty: Dec Y1 -> Jan Y2 vs Jan Y1 -> Dec Y2)
  const yearRange = new RegExp(
    `\\b((?:19|20)\\d{2})\\s*[-–—to]+\\s*(?:(${PRESENT_PAT})|((?:19|20)\\d{2}))\\b`,
    "i"
  );
  const m3 = text.match(yearRange);
  if (m3) {
    const sy = Number(m3[1]);
    if (sy > now.getUTCFullYear()) {
      return { kind: "future_or_empty", minMonths: 0, maxMonths: 0, intervalsMin: [], intervalsMax: [] };
    }

    const minStartIdx = toMonthIndex(sy, 11); // Dec of start year
    const maxStartIdx = toMonthIndex(sy, 0); // Jan of start year
    const minEndIdx = m3[2] ? curMonthIdx : Math.min(curMonthIdx, toMonthIndex(Number(m3[3]), 0)); // Jan of end year
    const maxEndIdx = m3[2] ? curMonthIdx : Math.min(curMonthIdx, toMonthIndex(Number(m3[3]), 11)); // Dec of end year

    const intervalsMin = minEndIdx >= minStartIdx ? [[minStartIdx, minEndIdx]] : [];
    const intervalsMax = maxEndIdx >= maxStartIdx ? [[maxStartIdx, maxEndIdx]] : [];
    return {
      kind: "year_only",
      minMonths: sumIntervalsMonths(intervalsMin),
      maxMonths: sumIntervalsMonths(intervalsMax),
      intervalsMin,
      intervalsMax,
    };
  }

  return { kind: "missing", minMonths: 0, maxMonths: 0, intervalsMin: [], intervalsMax: [] };
};

/**
 * Classifies whether a resume role or project entry aligns with target JD technologies/responsibilities
 * based on practical contributions (never bare job titles alone).
 */
const isEntryRelevantToJd = (entry, parsedJd) => {
  if (!entryHasRealContributionSentence(entry)) return false;
  const entryTitle = entry.title || "";
  const bodyLines = (entry.lines || [])
    .map(stripBulletPrefix)
    .filter((l) => isRealContributionSentence(l, { entryTitle }));
  const bodyText = bodyLines.join("\n");
  if (!bodyText) return false;

  const jdSkillKeys = new Set();
  for (const g of [...(parsedJd.requiredSkillGroups || []), ...(parsedJd.preferredSkillGroups || [])]) {
    for (const item of g.items) jdSkillKeys.add(item.key);
  }

  const entrySkills = extractSkills(bodyText, { category: "technical" });
  const hasTechOverlap = entrySkills.some((k) => jdSkillKeys.has(k));
  const hasCustomOverlap = [...jdSkillKeys].some(
    (k) => k.startsWith("custom:") && bodyText.toLowerCase().includes(k.replace("custom:", ""))
  );
  const hasRespOverlap = (parsedJd.responsibilities || []).some((r) =>
    r.resumeRegex.test(bodyText)
  );
  const hasDomainOverlap =
    jdSkillKeys.size === 0 && TECH_DOMAIN_CUE_REGEX.test(bodyText);

  return hasTechOverlap || hasCustomOverlap || hasRespOverlap || hasDomainOverlap;
};

/**
 * Shared tech-stack overlap check (handles labeled and unlabeled stack lines),
 * granting skill overlap ONLY when the project/entry also contains a real contribution sentence.
 */
const getEntryTechStackOverlap = (entry, parsedJd) => {
  if (!entryHasRealContributionSentence(entry)) return false;
  const entryTitle = entry.title || "";
  const stackLines = (entry.lines || [])
    .map(stripBulletPrefix)
    .filter((l) => isTechStackLine(l, { entryTitle }));
  if (stackLines.length === 0) return false;

  const stackText = stackLines.join("\n");
  const jdSkillKeys = new Set();
  for (const g of [...(parsedJd.requiredSkillGroups || []), ...(parsedJd.preferredSkillGroups || [])]) {
    for (const item of g.items) jdSkillKeys.add(item.key);
  }
  const stackSkills = extractSkills(stackText, { category: "technical" });
  const hasCanonical = stackSkills.some((k) => jdSkillKeys.has(k));
  const hasCustom = [...jdSkillKeys].some(
    (k) => k.startsWith("custom:") && stackText.toLowerCase().includes(k.replace("custom:", ""))
  );
  return hasCanonical || hasCustom;
};

/**
 * Computes categorized duration metrics and evaluates Relevant Experience & Projects (25 pts).
 */
const matchExperienceAndProjects = (parsedResume, parsedJd, { now = new Date() } = {}) => {
  const experienceEntries = parsedResume.experienceEntries || [];
  const projectEntries = parsedResume.projectEntries || [];

  const totalEmpIntervalsMin = [];
  const totalEmpIntervalsMax = [];
  const relevantEmpIntervalsMin = [];
  const relevantEmpIntervalsMax = [];
  const internshipIntervalsMin = [];
  const internshipIntervalsMax = [];
  const freelanceIntervalsMin = [];
  const researchIntervalsMin = [];
  const projectIntervalsMin = [];

  let hasMissingRelevantDates = false;
  let hasYearOnlyRelevantDates = false;
  let relevantEntryCount = 0;
  let unrelatedEntryCount = 0;

  for (const entry of experienceEntries) {
    const headerAndBody = [entry.title, ...entry.lines].join("\n");
    const isIntern = INTERNSHIP_OR_TRAINEE_REGEX.test(headerAndBody);
    const isFreelance = FREELANCE_OR_CONTRACT_REGEX.test(headerAndBody);
    const isResearch = RESEARCH_ROLE_REGEX.test(headerAndBody);
    const parsedInt = parseEntryInterval(headerAndBody, now);
    const relevant = isEntryRelevantToJd(entry, parsedJd);

    if (isIntern) {
      if (parsedInt.intervalsMin.length) internshipIntervalsMin.push(...parsedInt.intervalsMin);
      if (parsedInt.intervalsMax.length) internshipIntervalsMax.push(...parsedInt.intervalsMax);
      if (relevant) relevantEntryCount += 1;
      continue;
    }

    if (parsedInt.intervalsMin.length) totalEmpIntervalsMin.push(...parsedInt.intervalsMin);
    if (parsedInt.intervalsMax.length) totalEmpIntervalsMax.push(...parsedInt.intervalsMax);

    if (relevant) {
      relevantEntryCount += 1;
      if (parsedInt.kind === "missing") hasMissingRelevantDates = true;
      if (parsedInt.kind === "year_only") hasYearOnlyRelevantDates = true;
      if (parsedInt.intervalsMin.length) relevantEmpIntervalsMin.push(...parsedInt.intervalsMin);
      if (parsedInt.intervalsMax.length) relevantEmpIntervalsMax.push(...parsedInt.intervalsMax);
      if (isFreelance && parsedInt.intervalsMin.length) freelanceIntervalsMin.push(...parsedInt.intervalsMin);
      if (isResearch && parsedInt.intervalsMin.length) researchIntervalsMin.push(...parsedInt.intervalsMin);
    } else {
      unrelatedEntryCount += 1;
    }
  }

  for (const proj of projectEntries) {
    const headerAndBody = [proj.title, ...proj.lines].join("\n");
    const parsedInt = parseEntryInterval(headerAndBody, now);
    if (isEntryRelevantToJd(proj, parsedJd)) {
      relevantEntryCount += 1;
      if (parsedInt.intervalsMin.length) projectIntervalsMin.push(...parsedInt.intervalsMin);
    }
  }

  const durationSummary = {
    totalProfessionalMonths: sumIntervalsMonths(totalEmpIntervalsMin),
    relevantProfessionalMonths: sumIntervalsMonths(relevantEmpIntervalsMin),
    relevantProfessionalMaxMonths: sumIntervalsMonths(relevantEmpIntervalsMax),
    internshipMonths: sumIntervalsMonths(internshipIntervalsMin),
    freelanceMonths: sumIntervalsMonths(freelanceIntervalsMin),
    researchMonths: sumIntervalsMonths(researchIntervalsMin),
    projectMonths: sumIntervalsMonths(projectIntervalsMin),
    hasMissingRelevantDates,
    hasYearOnlyRelevantDates,
    relevantEntryCount,
    unrelatedEntryCount,
  };

  // =========================================================================
  // 1. exp_relevance_alignment (15 pts)
  // Bullet lines with practical contributions earn full 1.0 credit per target;
  // skills in a project/entry's "Tech Stack:" line earn partial 0.5 credit.
  // =========================================================================
  const relevantOrStackEntries = [...experienceEntries, ...projectEntries].filter(
    (entry) => isEntryRelevantToJd(entry, parsedJd) || getEntryTechStackOverlap(entry, parsedJd)
  );

  const allPracticalContributionLines = relevantOrStackEntries.flatMap((entry) => {
    const entryTitle = entry.title || "";
    return (entry.lines || [])
      .map(stripBulletPrefix)
      .filter((line) => isRealContributionSentence(line, { entryTitle }));
  });

  const allEntryTechStackLines = relevantOrStackEntries
    .filter((entry) => entryHasRealContributionSentence(entry))
    .flatMap((entry) => {
      const entryTitle = entry.title || "";
      return (entry.lines || [])
        .map(stripBulletPrefix)
        .filter((line) => isTechStackLine(line, { entryTitle }));
    });

  const practicalText = allPracticalContributionLines.join("\n");
  const techStackText = allEntryTechStackLines.join("\n");

  // Evaluate non-contradictory requirement GROUPS (so unused alternatives never penalize denominator)
  const targetGroups = [
    ...(parsedJd.requiredSkillGroups || []),
    ...(parsedJd.preferredSkillGroups || []),
  ].filter((g) => !g.contradictory && Array.isArray(g.items) && g.items.length > 0);
  const targetResponsibilities = parsedJd.responsibilities || [];
  const totalAlignmentTargets = targetGroups.length + targetResponsibilities.length;

  let expRelevanceCriterion;
  if (totalAlignmentTargets === 0) {
    expRelevanceCriterion = {
      id: "exp_relevance_alignment",
      category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
      label: "Relevant Practical Experience & Project Alignment",
      maxWeight: 15,
      applicableWeight: 0,
      assessableWeight: 0,
      earnedPoints: 0,
      normalizedScore: null,
      status: REQ_STATUS.NOT_APPLICABLE,
      inapplicableReason: "Job description lacks specific technical or responsibility targets for practical alignment.",
      evidence: "Not applicable (no target criteria in JD).",
    };
  } else {
    const practicalSkillsFound = extractSkills(practicalText);
    const techStackSkillsFound = extractSkills(techStackText);
    let matchedTargets = 0;
    let bulletFullCount = 0;
    let techStackPartialCount = 0;

    for (const group of targetGroups) {
      const itemCredits = group.items.map((item) => {
        const inBullet =
          item.type === "canonical"
            ? practicalSkillsFound.includes(item.key)
            : new RegExp(`\\b${item.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(practicalText);
        if (inBullet) return 1.0;

        const inTechStack =
          item.type === "canonical"
            ? techStackSkillsFound.includes(item.key)
            : new RegExp(`\\b${item.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(techStackText);
        return inTechStack ? 0.5 : 0;
      });

      const minReq = Math.max(1, group.minRequired || 1);
      const topCredits = [...itemCredits].sort((a, b) => b - a).slice(0, minReq);
      const groupCredit = Math.min(1, topCredits.reduce((s, c) => s + c, 0) / minReq);

      if (groupCredit > 0) {
        matchedTargets += groupCredit;
        if (groupCredit >= 1) bulletFullCount += 1;
        else techStackPartialCount += 1;
      }
    }
    for (const resp of targetResponsibilities) {
      if (resp.resumeRegex.test(practicalText)) {
        matchedTargets += 1;
        bulletFullCount += 1;
      }
    }

    const ratio = matchedTargets / totalAlignmentTargets;
    let earned = 0;
    let status = REQ_STATUS.MISSING;
    if ((allPracticalContributionLines.length === 0 && allEntryTechStackLines.length === 0) || matchedTargets === 0) {
      earned = 0;
      status = REQ_STATUS.MISSING;
    } else if (ratio >= 0.6 && bulletFullCount > 0) {
      earned = 15;
      status = REQ_STATUS.MATCHED;
    } else if (ratio >= 0.25) {
      earned = 9;
      status = REQ_STATUS.PARTIALLY_SUPPORTED;
    } else {
      earned = 4;
      status = REQ_STATUS.PARTIALLY_SUPPORTED;
    }

    expRelevanceCriterion = {
      id: "exp_relevance_alignment",
      category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
      label: "Relevant Practical Experience & Project Alignment",
      maxWeight: 15,
      applicableWeight: 15,
      assessableWeight: 15,
      earnedPoints: earned,
      normalizedScore: Math.round((earned / 15) * 100),
      status,
      evidence: `${Math.round(matchedTargets * 100) / 100}/${totalAlignmentTargets} JD skill group/activity targets matched (${bulletFullCount} bullet-backed full credit, ${techStackPartialCount} Tech Stack partial credit; ${relevantEntryCount} relevant, ${unrelatedEntryCount} unrelated entry/entries).`,
    };
  }

  // =========================================================================
  // 2. exp_duration_sufficiency (10 pts)
  // No explicit minimum duration requirement -> Not applicable cleanly.
  // =========================================================================
  const expReq = parsedJd.experienceExpectation;
  let durationCriterion;

  if (
    expReq.mode === "none_required" ||
    expReq.mode === "unspecified" ||
    expReq.mode === "projects_accepted"
  ) {
    durationCriterion = {
      id: "exp_duration_sufficiency",
      category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
      label: "Requested Experience Duration",
      maxWeight: 10,
      applicableWeight: 0,
      assessableWeight: 0,
      earnedPoints: 0,
      normalizedScore: null,
      status: REQ_STATUS.NOT_APPLICABLE,
      inapplicableReason:
        expReq.mode === "none_required"
          ? "Job description explicitly requires no prior professional experience."
          : expReq.mode === "projects_accepted"
          ? "Job description accepts projects without specifying a minimum experience duration threshold."
          : "Job description does not specify a professional experience duration.",
      evidence: expReq.rawText || "No minimum duration requirement stated.",
    };
  } else {
    // explicit duration (years or months) required
    const requiredMonths = Number(expReq.minMonths || expReq.minYears * 12);
    const minApplicableMonths =
      durationSummary.relevantProfessionalMonths +
      (expReq.acceptsProjectsOrInternships
        ? durationSummary.internshipMonths + durationSummary.projectMonths
        : 0);
    const maxApplicableMonths =
      durationSummary.relevantProfessionalMaxMonths +
      (expReq.acceptsProjectsOrInternships
        ? durationSummary.internshipMonths + durationSummary.projectMonths
        : 0);

    // Year-only ambiguity spanning threshold OR missing dates on relevant roles -> Unverified
    const ambiguousYearOnly =
      hasYearOnlyRelevantDates &&
      minApplicableMonths < requiredMonths &&
      maxApplicableMonths >= requiredMonths;

    if ((hasMissingRelevantDates && minApplicableMonths < requiredMonths) || ambiguousYearOnly) {
      durationCriterion = {
        id: "exp_duration_sufficiency",
        category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
        label: "Requested Experience Duration",
        maxWeight: 10,
        applicableWeight: 10,
        assessableWeight: 0,
        earnedPoints: 0,
        normalizedScore: null,
        status: REQ_STATUS.UNVERIFIED,
        evidence: hasMissingRelevantDates
          ? `JD requires ${expReq.minYears}+ years; relevant employment entries are missing parseable dates (${minApplicableMonths} verified months).`
          : `JD requires ${expReq.minYears}+ years; year-only employment dates span ${minApplicableMonths}–${maxApplicableMonths} months without month precision.`,
      };
    } else {
      let earned = 0;
      let status = REQ_STATUS.MISSING;
      if (minApplicableMonths >= requiredMonths) {
        earned = 10;
        status = REQ_STATUS.MATCHED;
      } else if (minApplicableMonths >= Math.round(requiredMonths * 0.6)) {
        earned = 6;
        status = REQ_STATUS.PARTIALLY_SUPPORTED;
      } else if (minApplicableMonths > 0) {
        earned = 2;
        status = REQ_STATUS.PARTIALLY_SUPPORTED;
      }

      durationCriterion = {
        id: "exp_duration_sufficiency",
        category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
        label: "Requested Experience Duration",
        maxWeight: 10,
        applicableWeight: 10,
        assessableWeight: 10,
        earnedPoints: earned,
        normalizedScore: Math.round((earned / 10) * 100),
        status,
        evidence: `Verified ${minApplicableMonths} relevant months (total employment=${durationSummary.totalProfessionalMonths}m, freelance=${durationSummary.freelanceMonths}m, internships=${durationSummary.internshipMonths}m, projects=${durationSummary.projectMonths}m) vs. required ${requiredMonths}m (${expReq.minYears}+ yrs).`,
      };
    }
  }

  return {
    criteria: [expRelevanceCriterion, durationCriterion],
    durationSummary,
  };
};

module.exports = {
  matchExperienceAndProjects,
  mergeIntervals,
  parseEntryInterval,
};
