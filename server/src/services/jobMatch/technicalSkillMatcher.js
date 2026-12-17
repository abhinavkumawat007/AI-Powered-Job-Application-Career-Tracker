const {
  CATEGORY_META,
  REQ_STATUS,
  EVIDENCE_WEIGHTS,
  roundTwo,
} = require("./jobMatchConfig");
const {
  SKILLS,
  containsSkill,
  extractSkills,
} = require("../../utils/skillUtils");
const {
  classifyCanonicalSkillEvidence,
  classifyClauseLevel,
  splitSkillClauses,
} = require("../resumeQuality/skillEvidenceAssessment");
const {
  stripBulletPrefix,
  redactSensitiveText,
  segmentEntries,
  isTechStackLine,
  isRealContributionSentence,
  entryHasRealContributionSentence,
} = require("../resumeQuality/resumeContentParser");

// Future learning intentions or negations MUST NEVER grant current proficiency points
const NON_PROFICIENCY_INTENT_REGEX =
  /\b(?:interested\s+in\s+learn(?:ing)?|planning\s+to\s+learn|currently\s+learn(?:ing)?|looking\s+to\s+learn|want\s+to\s+learn|eager\s+to\s+learn|hoping\s+to\s+learn|will\s+learn|no\s+(?:prior\s+)?experience\s+(?:with|in)|familiarity\s+none)\b/i;

const IMPL_VERB_REGEX =
  /\b(?:built|implemented|engineered|architected|designed|developed|integrated|deployed|configured|optimized|refactored|migrated|automated|tested|queried|containerized|secured|validated)\b/i;

const UNRECOGNIZED_BREAK_HEADING_REGEX =
  /^(?:hobbies|interests|extracurricular(?:\s+activities)?|volunteering|references|personal\s+details|declaration|activities|other\s+information)\b[:\s-]*$/i;

/**
 * Strips lines expressing future learning intentions or negated experience
 * so they cannot contribute false positive skill matches or points,
 * and stops `skills` blocks cleanly before unrecognized non-skill headings like HOBBIES.
 */
const sanitizeResumeTextForProficiency = (parsedResume) => {
  const cleanLines = [];
  const excludedLearningLines = [];

  for (const rawLine of String(parsedResume?.text || "").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (NON_PROFICIENCY_INTENT_REGEX.test(trimmed)) {
      excludedLearningLines.push(redactSensitiveText(trimmed).slice(0, 100));
      continue;
    }
    cleanLines.push(rawLine);
  }

  // Filter sections cleanly and move lines after HOBBIES/INTERESTS out of `skills`
  const cleanSections = {};
  const unrelatedLines = [];
  for (const [secKey, secObj] of Object.entries(parsedResume?.sections || {})) {
    const kept = [];
    let hitBreakHeading = false;
    for (const l of secObj?.lines || []) {
      if (NON_PROFICIENCY_INTENT_REGEX.test(l)) continue;
      if (secKey === "skills" && UNRECOGNIZED_BREAK_HEADING_REGEX.test(l.trim())) {
        hitBreakHeading = true;
        continue;
      }
      if (hitBreakHeading) {
        unrelatedLines.push(l);
      } else {
        kept.push(l);
      }
    }
    cleanSections[secKey] = {
      lines: kept,
      bullets: kept.map(stripBulletPrefix),
      plainText: kept.map(stripBulletPrefix).join("\n"),
    };
  }
  if (unrelatedLines.length > 0) {
    cleanSections._unrelated = {
      lines: unrelatedLines,
      bullets: unrelatedLines.map(stripBulletPrefix),
      plainText: unrelatedLines.join("\n"),
    };
  }

  return {
    cleanedParsedResume: {
      ...parsedResume,
      text: cleanLines.join("\n"),
      sections: cleanSections,
      experienceEntries: segmentEntries(cleanSections.experience?.lines || []),
      projectEntries: segmentEntries(cleanSections.projects?.lines || []),
      researchEntries: segmentEntries(cleanSections.research?.lines || []),
    },
    excludedLearningLines,
  };
};

/**
 * Finds the best redacted evidence line and weight for a single skill item
 * (`canonical` key or conservative `custom:` technology name) using the calibrated 6-tier hierarchy:
 * - Detailed implementation: 1.0
 * - Clear practical contribution: 0.85
 * - Substantive project association: 0.7
 * - Explicit declaration: 0.6
 * - Weak contextual evidence (mention_only): 0.3
 * - Unrelated prose / missing: 0.0
 */
const evaluateSingleSkillItem = (item, evidenceMap, cleanedParsedResume, priority) => {
  const declaredWeight =
    priority === "preferred"
      ? EVIDENCE_WEIGHTS.DECLARED_PREFERRED
      : EVIDENCE_WEIGHTS.DECLARED_REQUIRED;

  const practicalLines = [
    ...(cleanedParsedResume.sections?.experience?.lines || []),
    ...(cleanedParsedResume.sections?.projects?.lines || []),
    ...(cleanedParsedResume.sections?.research?.lines || []),
  ].map(stripBulletPrefix);

  const skillsLines = (cleanedParsedResume.sections?.skills?.lines || []).map(stripBulletPrefix);
  const summaryLines = (cleanedParsedResume.sections?.summary?.lines || []).map(stripBulletPrefix);

  if (item.type === "canonical") {
    const info = evidenceMap.get(item.key);
    if (!info) {
      return {
        skill: item.name,
        key: item.key,
        evidenceTier: "missing",
        scoreRatio: EVIDENCE_WEIGHTS.MISSING,
        snippet: "Not found in resume evidence",
      };
    }

    let scoreRatio = EVIDENCE_WEIGHTS.MISSING;
    let evidenceTier = "unrelated_prose";

    if (info.level === "detailed_implementation") {
      scoreRatio = EVIDENCE_WEIGHTS.PRACTICAL;
      evidenceTier = "detailed_implementation";
    } else if (info.level === "clear_contribution") {
      scoreRatio = EVIDENCE_WEIGHTS.CLEAR_CONTRIBUTION;
      evidenceTier = "clear_contribution";
    } else if (info.level === "project_associated") {
      scoreRatio = EVIDENCE_WEIGHTS.PROJECT_ASSOCIATED;
      evidenceTier = "project_associated";
    } else if (info.level === "list_only") {
      const inDeclaredSection =
        extractSkills([...skillsLines, ...summaryLines].join("\n")).includes(item.key);
      if (inDeclaredSection) {
        scoreRatio = declaredWeight;
        evidenceTier = "explicit_declaration";
      } else {
        scoreRatio = EVIDENCE_WEIGHTS.UNRELATED_MENTION;
        evidenceTier = "unrelated_prose";
      }
    } else if (info.level === "mention_only") {
      scoreRatio = EVIDENCE_WEIGHTS.WEAK_CONTEXT;
      evidenceTier = "weak_contextual";
    } else {
      scoreRatio = EVIDENCE_WEIGHTS.UNRELATED_MENTION;
      evidenceTier = "unrelated_prose";
    }

    // Grab redacted line snippet prioritizing real contribution bullets over stack lines when appropriate
    let matchedLine = null;
    if (
      evidenceTier === "detailed_implementation" ||
      evidenceTier === "clear_contribution"
    ) {
      for (const line of practicalLines) {
        if (
          !isTechStackLine(line) &&
          isRealContributionSentence(line) &&
          extractSkills(line).includes(item.key)
        ) {
          matchedLine = redactSensitiveText(line).slice(0, 120);
          break;
        }
      }
    }
    if (!matchedLine) {
      const fallbackPool =
        evidenceTier === "explicit_declaration"
          ? [...skillsLines, ...summaryLines]
          : [...practicalLines, ...skillsLines, ...summaryLines];
      for (const line of fallbackPool) {
        if (extractSkills(line).includes(item.key)) {
          matchedLine = redactSensitiveText(line).slice(0, 120);
          break;
        }
      }
    }

    return {
      skill: item.name,
      key: item.key,
      evidenceTier,
      scoreRatio,
      snippet:
        matchedLine ||
        (scoreRatio > 0
          ? "Found in declared skills section"
          : "Mentioned only in unrelated prose (0 proficiency credit)"),
    };
  }

  // Conservative custom / unfamiliar technology matching (verbatim word-safe, same shared stack/contribution rules)
  const term = item.name;
  const entryBuckets = [
    ...(cleanedParsedResume.experienceEntries || []),
    ...(cleanedParsedResume.projectEntries || []),
    ...(cleanedParsedResume.researchEntries || []),
  ];
  for (const entry of entryBuckets) {
    const entrySubstantive = entryHasRealContributionSentence(entry);
    const entryTitle = entry.title || "";
    for (const rawLine of entry.lines || []) {
      const line = stripBulletPrefix(rawLine).trim();
      if (!line || !containsSkill(line, term)) continue;
      const isTagLine = isTechStackLine(line, { entryTitle });
      const clauses = isTagLine ? [line] : splitSkillClauses(line);
      let bestLevel = "unrelated_only";
      for (const clause of clauses) {
        if (!containsSkill(clause, term)) continue;
        const clauseLevel = classifyClauseLevel(clause, {
          isTagLine,
          isSubstantiveEntry: entrySubstantive,
        });
        if (clauseLevel !== "unrelated_only") {
          bestLevel = clauseLevel;
          break;
        }
      }
      if (bestLevel === "unrelated_only") continue;
      const tierMap = {
        detailed_implementation: { tier: "detailed_implementation", ratio: EVIDENCE_WEIGHTS.PRACTICAL },
        clear_contribution: { tier: "clear_contribution", ratio: EVIDENCE_WEIGHTS.CLEAR_CONTRIBUTION },
        project_associated: { tier: "project_associated", ratio: EVIDENCE_WEIGHTS.PROJECT_ASSOCIATED },
        mention_only: { tier: "weak_contextual", ratio: EVIDENCE_WEIGHTS.WEAK_CONTEXT },
        unrelated_only: { tier: "unrelated_prose", ratio: EVIDENCE_WEIGHTS.UNRELATED_MENTION },
      };
      const resolved = tierMap[bestLevel] || tierMap.mention_only;
      return {
        skill: term,
        key: item.key,
        evidenceTier: resolved.tier,
        scoreRatio: resolved.ratio,
        snippet: redactSensitiveText(line).slice(0, 120),
      };
    }
  }

  for (const line of [...skillsLines, ...summaryLines]) {
    if (containsSkill(line, term)) {
      return {
        skill: term,
        key: item.key,
        evidenceTier: "explicit_declaration",
        scoreRatio: declaredWeight,
        snippet: redactSensitiveText(line).slice(0, 120),
      };
    }
  }

  return {
    skill: term,
    key: item.key,
    evidenceTier: "missing",
    scoreRatio: EVIDENCE_WEIGHTS.MISSING,
    snippet: "Not found in resume evidence",
  };
};

/**
 * Computes additive group-level presence vs weighted evidence summary across
 * ALL, ANY_OF, and MIN_COUNT requirement groups so partially satisfied groups
 * (e.g. MIN_COUNT=2 with only 1 satisfied) are never counted as fully satisfied.
 */
const buildRequiredSkillsSummary = (requirementEvaluations = [], weightedScorePercent = null) => {
  const totalRequiredGroups = requirementEvaluations.length;
  let groupsWithDetectedEvidence = 0;
  let fullySatisfiedGroups = 0;
  let partiallySatisfiedGroups = 0;
  let practicalEvidenceGroups = 0;
  let declarationOnlyGroups = 0;
  let missingGroups = 0;
  let unverifiedGroups = 0;

  for (const req of requirementEvaluations) {
    if (req.status === REQ_STATUS.UNVERIFIED) {
      unverifiedGroups += 1;
      continue;
    }

    const items = Array.isArray(req.items) ? req.items : [];
    const effectiveMin =
      req.operator === "ALL" ? Math.max(1, items.length) : Math.max(1, req.minRequired || 1);
    const topItems = [...items]
      .sort((a, b) => (b.scoreRatio || 0) - (a.scoreRatio || 0))
      .slice(0, effectiveMin);

    const anyDetected = topItems.some((i) => (i.scoreRatio || 0) > 0);
    const allMet = topItems.length >= effectiveMin && topItems.every((i) => (i.scoreRatio || 0) >= 0.84);
    const hasPractical = topItems.some((i) => (i.scoreRatio || 0) >= 0.7);

    if (!anyDetected) {
      missingGroups += 1;
      continue;
    }

    groupsWithDetectedEvidence += 1;
    if (allMet) {
      fullySatisfiedGroups += 1;
    } else {
      partiallySatisfiedGroups += 1;
    }

    if (hasPractical) {
      practicalEvidenceGroups += 1;
    } else {
      declarationOnlyGroups += 1;
    }
  }

  return {
    totalRequiredGroups,
    groupsWithDetectedEvidence,
    fullySatisfiedGroups,
    partiallySatisfiedGroups,
    practicalEvidenceGroups,
    declarationOnlyGroups,
    missingGroups,
    unverifiedGroups,
    weightedScorePercent,
  };
};

/**
 * Evaluates a list of requirement groups inside either Required (40) or Preferred (15).
 * Allocates category weight equally across all groups before assessment so Unverified groups
 * retain applicableWeight while sitting out of assessableWeight.
 */
const matchSkillCategory = ({
  groups,
  categoryMeta,
  priority,
  evidenceMap,
  cleanedParsedResume,
}) => {
  if (!Array.isArray(groups) || groups.length === 0) {
    return {
      criterion: {
        id: priority === "required" ? "req_technical_skills" : "pref_skills_alignment",
        category: categoryMeta.id,
        label: categoryMeta.label,
        maxWeight: categoryMeta.maxWeight,
        applicableWeight: 0,
        assessableWeight: 0,
        earnedPoints: 0,
        normalizedScore: null,
        coverage: null,
        status: REQ_STATUS.NOT_APPLICABLE,
        inapplicableReason:
          priority === "preferred"
            ? "Job description did not specify preferred technical skills."
            : "Job description did not specify required technical skills.",
        requirementEvaluations: [],
      },
      matchedSkills: [],
      declaredOnlySkills: [],
      missingSkills: [],
      requirementEvaluations: [],
      summary: priority === "required" ? buildRequiredSkillsSummary([], null) : null,
    };
  }

  const perGroupWeight = categoryMeta.maxWeight / groups.length;
  let applicableWeight = 0;
  let assessableWeight = 0;
  let earnedPoints = 0;

  const matchedSkills = [];
  const declaredOnlySkills = [];
  const missingSkills = [];
  const requirementEvaluations = [];

  for (const group of groups) {
    applicableWeight += perGroupWeight;

    if (group.contradictory) {
      requirementEvaluations.push({
        id: `${priority}_${group.items.map((i) => i.key).join("_or_")}`,
        category: categoryMeta.id,
        operator: group.operator,
        minRequired: group.minRequired,
        priority,
        isMandatoryPrerequisite: false,
        maxWeight: roundTwo(perGroupWeight),
        earnedPoints: 0,
        status: REQ_STATUS.UNVERIFIED,
        rawRequirement: group.rawText,
        items: group.items.map((i) => ({ skill: i.name, evidenceTier: "ambiguous", scoreRatio: 0, snippet: "Contradictory requirement modifiers in JD" })),
        explanation: "Contradictory mandatory and optional wording in job description; marked Unverified.",
      });
      continue;
    }

    const evaluatedItems = group.items.map((item) =>
      evaluateSingleSkillItem(item, evidenceMap, cleanedParsedResume, priority)
    );

    const sortedScores = [...evaluatedItems]
      .sort((a, b) => b.scoreRatio - a.scoreRatio)
      .slice(0, group.minRequired);

    const groupScoreRatio =
      sortedScores.reduce((sum, x) => sum + x.scoreRatio, 0) /
      Math.max(1, group.minRequired);

    assessableWeight += perGroupWeight;
    const groupEarned = groupScoreRatio * perGroupWeight;
    earnedPoints += groupEarned;

    let groupStatus = REQ_STATUS.MISSING;
    if (groupScoreRatio >= 0.84) {
      groupStatus = REQ_STATUS.MATCHED;
    } else if (groupScoreRatio > 0) {
      groupStatus = REQ_STATUS.PARTIALLY_SUPPORTED;
    }

    // Populate summary lists without double-penalizing unused alternatives inside satisfied groups
    if (groupStatus === REQ_STATUS.MATCHED) {
      for (const item of sortedScores) {
        matchedSkills.push(item.skill);
      }
    } else if (groupStatus === REQ_STATUS.PARTIALLY_SUPPORTED) {
      for (const item of sortedScores) {
        if (item.scoreRatio >= 0.84) matchedSkills.push(item.skill);
        else if (item.scoreRatio > 0) declaredOnlySkills.push(item.skill);
        else missingSkills.push(item.skill);
      }
    } else {
      if (group.operator === "ALL") {
        for (const item of evaluatedItems) missingSkills.push(item.skill);
      } else {
        missingSkills.push(evaluatedItems.map((i) => i.skill).join(" or "));
      }
    }

    const hasPractical = sortedScores.some((x) => x.scoreRatio >= 0.84);
    const explanation =
      groupStatus === REQ_STATUS.MATCHED
        ? hasPractical
          ? "Supported by practical implementation or contribution context in work/project history."
          : "All required options met."
        : groupStatus === REQ_STATUS.PARTIALLY_SUPPORTED
        ? "Supported via substantive project tag, explicit skill declaration, or weak contextual mention rather than full implementation depth."
        : "Not evidenced in active resume sections.";

    requirementEvaluations.push({
      id: `${priority}_${group.items.map((i) => i.key).join("_or_")}`,
      category: categoryMeta.id,
      operator: group.operator,
      minRequired: group.minRequired,
      priority,
      isMandatoryPrerequisite: Boolean(group.isMandatoryPrerequisite),
      maxWeight: roundTwo(perGroupWeight),
      earnedPoints: roundTwo(groupEarned),
      scoreRatio: roundTwo(groupScoreRatio),
      status: groupStatus,
      rawRequirement: group.rawText,
      items: evaluatedItems,
      explanation,
    });
  }

  const normalizedScore =
    assessableWeight > 0
      ? Math.min(100, Math.max(0, Math.round((earnedPoints / assessableWeight) * 100)))
      : null;

  const coverage =
    applicableWeight > 0
      ? Math.round((assessableWeight / applicableWeight) * 10000) / 100
      : null;

  const summary =
    priority === "required"
      ? buildRequiredSkillsSummary(requirementEvaluations, normalizedScore)
      : null;

  return {
    criterion: {
      id: priority === "required" ? "req_technical_skills" : "pref_skills_alignment",
      category: categoryMeta.id,
      label: categoryMeta.label,
      maxWeight: categoryMeta.maxWeight,
      applicableWeight,
      assessableWeight,
      earnedPoints,
      normalizedScore,
      coverage,
      status:
        assessableWeight === 0
          ? REQ_STATUS.UNVERIFIED
          : normalizedScore >= 80
          ? REQ_STATUS.MATCHED
          : normalizedScore > 0
          ? REQ_STATUS.PARTIALLY_SUPPORTED
          : REQ_STATUS.MISSING,
      requirementEvaluations,
    },
    matchedSkills: [...new Set(matchedSkills)],
    declaredOnlySkills: [...new Set(declaredOnlySkills)],
    missingSkills: [...new Set(missingSkills)],
    requirementEvaluations,
    summary,
  };
};

/**
 * Evaluates Required Technical Skills (40) and Preferred Skills (15).
 */
const matchTechnicalSkills = (parsedResume, parsedJd) => {
  const { cleanedParsedResume, excludedLearningLines } =
    sanitizeResumeTextForProficiency(parsedResume);

  const canonicalEvidence = classifyCanonicalSkillEvidence(cleanedParsedResume);
  const evidenceMap = new Map(canonicalEvidence.skills.map((s) => [s.key, s]));

  const requiredResult = matchSkillCategory({
    groups: parsedJd.requiredSkillGroups,
    categoryMeta: CATEGORY_META.REQUIRED_SKILLS,
    priority: "required",
    evidenceMap,
    cleanedParsedResume,
  });

  const preferredResult = matchSkillCategory({
    groups: parsedJd.preferredSkillGroups,
    categoryMeta: CATEGORY_META.PREFERRED_SKILLS,
    priority: "preferred",
    evidenceMap,
    cleanedParsedResume,
  });

  return {
    requiredResult,
    preferredResult,
    cleanedParsedResume,
    excludedLearningLines,
  };
};

module.exports = {
  matchTechnicalSkills,
  sanitizeResumeTextForProficiency,
  buildRequiredSkillsSummary,
};
