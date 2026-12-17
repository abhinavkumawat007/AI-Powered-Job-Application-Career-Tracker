const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  createQualityCheck,
} = require("./resumeQualityConfig");
const { SKILLS, extractSkills, displaySkills } = require("../../utils/skillUtils");
const {
  stripBulletPrefix,
  segmentEntries,
  isTechStackLine,
  entryHasRealContributionSentence,
} = require("./resumeContentParser");

const IMPLEMENTATION_VERB_REGEX =
  /\b(?:built|implemented|engineered|architected|designed|developed|integrated|deployed|configured|optimized|refactored|migrated|automated|tested|queried|containerized|secured|validated|structured|modeled|trained|evaluated|benchmarked|built\s+with)\b/i;

const CONTRIBUTION_OUTCOME_REGEX =
  /\b(?:rest\s+apis?|apis?|endpoints?|routes?|middleware|schemas?|index(?:es|ing)?|pipelines?|preprocessing|authentication|authorization|components?|hooks?|dashboards?|quer(?:y|ies)|cach(?:e|ing)|automated\s+tests?|unit\s+tests?|integration\s+tests?|regression\s+tests?|test\s+suites?|tests?|regression\s+models?|classification\s+models?|ci\/cd|containers?|fallback|webhooks?|validation|microservices?|modules?|scripts?|reducers?|migrations?|workflows?|services?|throughput|latency|error\s+handling|web\s+applications?|backend\s+services?|database\s+services?|role[- ]based\s+access)\b/i;

const DETAILED_IMPL_DEPTH_REGEX =
  /\b(?:middleware|schemas?|index(?:es|ing)?|pipelines?|preprocessing|authentication|authorization|fallback|cach(?:e|ing)|webhooks?|rate[- ]?limit(?:ing)?|role[- ]based\s+access|containers?|migrations?|workflows?|production|distributed|regression\s+models?|automated\s+tests?|unit\s+tests?|integration\s+tests?|test\s+suites?|ci\/cd|r²|r\^?2|rmse|mae|mse|cross[- ]validation|hyperparameter)\b/i;

const LEARNING_INTENT_REGEX =
  /\b(?:interested\s+in\s+learning|currently\s+learning|planning\s+to\s+learn|want\s+to\s+learn|eager\s+to\s+learn|looking\s+forward\s+to\s+learning|hope\s+to\s+learn|to\s+be\s+learned)\b/i;

const CLAUSE_PROSE_GLUE_WORDS = new Set([
  "the", "a", "an", "to", "for", "of", "in", "on", "by", "with", "using", "via",
  "from", "into", "that", "which", "while", "because", "so", "without", "instead",
  "over", "and", "or", "as", "at", "during", "across", "within", "through",
]);

const ABBREVIATIONS_SHIELD_REGEX = /\b(?:e\.g|i\.e|etc|vs)\.(?=\s)/gi;

/**
 * Splits a resume line into independent clauses/sentences without breaking
 * punctuation inside skill names (Node.js, React.js, Next.js, Express.js),
 * decimal/version numbers (v2.4.5, 99.8%), or abbreviations (e.g., i.e., vs.).
 */
const splitSkillClauses = (rawLine) => {
  const clean = stripBulletPrefix(rawLine || "").trim();
  if (!clean) return [];

  const shielded = clean.replace(ABBREVIATIONS_SHIELD_REGEX, (m) =>
    m.replace(".", "\u0000")
  );

  // Split on semicolons, discourse contrasts, pipes, parenthetical keyword tags,
  // or sentence-ending punctuation followed by whitespace + sentence start.
  const rawParts = shielded
    .split(
      /;\s+|\s*\|\s*|\b(?:whereas|separately)\b|(?:\s*[—–-]{1,2}\s*(?=(?:keywords?|tags?|skills?|tools?)\s*:))|(?<=[a-z0-9)])[.!?]+\s+(?=[A-Z0-9"'\-(])|(?=\((?:keywords?|tags?|also|tools?)\s*:)/i
    )
    .map((p) => p.replace(/\u0000/g, ".").replace(/^\(|\)$/g, "").trim())
    .filter(Boolean);

  return rawParts.length > 0 ? rawParts : [clean];
};

/**
 * Detects bare comma/space-separated keyword dumps or unlabeled tag lists lacking
 * sentence grammar and implementation verbs so keyword stuffing cannot earn practical credit.
 */
const isUnlinkedKeywordListClause = (clean) => {
  if (!clean) return true;
  if (/^(?:keywords?|tags?|buzzwords?)\s*:/i.test(clean)) return true;

  const words = clean.split(/\s+/).filter(Boolean);
  const commaParts = clean.split(/[,;|•·/]+/).map((p) => p.trim()).filter(Boolean);
  const hasImplVerb = IMPLEMENTATION_VERB_REGEX.test(clean);
  const proseGlueCount = words.filter((w) =>
    CLAUSE_PROSE_GLUE_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, ""))
  ).length;

  if (!hasImplVerb && commaParts.length >= 2 && proseGlueCount <= 1) return true;
  if (
    !hasImplVerb &&
    words.length >= 3 &&
    proseGlueCount === 0 &&
    extractSkills(clean).length >= 2
  ) {
    return true;
  }
  return false;
};

const SKILL_EVIDENCE_RANK = {
  unrelated_only: 0,
  mention_only: 1,
  list_only: 2,
  project_associated: 3,
  clear_contribution: 4,
  detailed_implementation: 5,
};

const isSubstantivePracticalEntry = (entry) => entryHasRealContributionSentence(entry);

/**
 * Classifies one clause (within an entry) into one of the calibrated evidence tiers without
 * allowing bare verb-only/artifact-only phrases or keyword dumps to reach practical contribution.
 * Tech-stack lines (with or without a "Tech Stack:" label) earn skill credit ONLY when
 * that project/entry also contains a real contribution sentence.
 */
const classifyClauseLevel = (clauseText, { isTagLine = false, isSubstantiveEntry = false } = {}) => {
  const clean = stripBulletPrefix(clauseText || "").trim();
  if (!clean || LEARNING_INTENT_REGEX.test(clean)) return "unrelated_only";

  if (isTagLine) {
    return isSubstantiveEntry ? "project_associated" : "unrelated_only";
  }

  if (isUnlinkedKeywordListClause(clean)) {
    return "unrelated_only";
  }

  const words = clean.split(/\s+/).filter(Boolean);
  const hasImplVerb = IMPLEMENTATION_VERB_REGEX.test(clean);
  const hasArtifact = CONTRIBUTION_OUTCOME_REGEX.test(clean);
  const hasShortTagPattern =
    /^(?:used|worked\s+with|familiar\s+with|leveraged)\b/i.test(clean) &&
    !hasArtifact;

  if (hasShortTagPattern || (!hasImplVerb && !hasArtifact && words.length <= 6)) {
    return "mention_only";
  }

  // Guard against dense verb+keyword-dump sentences lacking descriptive architecture prose
  const clauseSkills = extractSkills(clean);
  const commaCount = (clean.match(/,/g) || []).length;
  const approxNonSkillWords = Math.max(0, words.length - clauseSkills.length);
  const isOverstuffedActionList =
    clauseSkills.length >= 6 && commaCount >= 4 && approxNonSkillWords < 5;

  if (isOverstuffedActionList) {
    return isSubstantiveEntry ? "project_associated" : "mention_only";
  }

  // Require BOTH an active implementation verb AND a concrete artifact/contribution
  // in the same clause to establish >= 0.85x practical contribution evidence.
  if (hasImplVerb && hasArtifact && words.length >= 5) {
    const artifactMatches = clean.match(new RegExp(CONTRIBUTION_OUTCOME_REGEX.source, "gi")) || [];
    const hasDepth =
      (DETAILED_IMPL_DEPTH_REGEX.test(clean) &&
        (words.length >= 8 || artifactMatches.length >= 2 || /\d/.test(clean))) ||
      (artifactMatches.length >= 2 && words.length >= 8);

    return hasDepth ? "detailed_implementation" : "clear_contribution";
  }

  // Action verb alone or artifact alone inside a substantive entry earns project_associated (0.7x)
  if ((hasImplVerb || hasArtifact || words.length >= 6) && isSubstantiveEntry) {
    return "project_associated";
  }

  return "mention_only";
};

const NON_TECH_PROSE_WORDS = new Set([
  "the", "and", "with", "for", "from", "using", "built", "developed", "implemented",
  "project", "projects", "experience", "education", "summary", "skills", "technical",
  "tools", "languages", "frameworks", "databases", "platform", "system", "application",
  "university", "college", "institute", "bachelor", "master", "degree", "expected",
  "present", "current", "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december", "india", "remote",
]);

/**
 * Conservatively collects explicit stack/skills list entries to detect
 * unfamiliar technologies outside the canonical 66-entry dictionary without
 * misclassifying normal capitalized prose words.
 */
const extractDeclaredSkillItems = (parsedResume) => {
  const { sections } = parsedResume;
  const candidateLines = [
    ...(sections.skills?.lines || []),
    ...(sections.projects?.lines || []).filter((l) => isTechStackLine(l)),
    ...(sections.experience?.lines || []).filter((l) => isTechStackLine(l)),
  ];

  const items = new Set();
  for (const rawLine of candidateLines) {
    const clean = stripBulletPrefix(rawLine)
      // Remove category prefix labels like "Languages:", "Backend:", "Tech Stack:"
      .replace(/^[a-z\s/&+-]{2,28}:\s*/i, "");

    const tokens = clean
      .split(/[,;|•·/]+/)
      .map((t) => t.trim().replace(/^[(-]+|[).:-]+$/g, ""))
      .filter(Boolean);

    for (const tok of tokens) {
      if (tok.length < 2 || tok.length > 32) continue;
      if (/^\d+$/.test(tok)) continue;
      if (NON_TECH_PROSE_WORDS.has(tok.toLowerCase())) continue;
      items.add(tok);
    }
  }
  return [...items];
};

/**
 * Classifies each canonical skill across 6 mutually exclusive calibrated tiers:
 * - "detailed_implementation" (1.0x): active verb + concrete artifact + detailed depth
 * - "clear_contribution" (0.85x): active verb + concrete contribution/artifact linked to skill
 * - "project_associated" (0.7x): skill tied to substantive project/experience (incl. Tech stack:)
 * - "list_only" (0.6x): explicitly declared in Skills / Summary
 * - "mention_only" (0.3x): brief/unsubstantiated mention inside Experience/Projects/Research
 * - "unrelated_only" (0.0x): appears only outside Skills/Summary/Experience/Projects/Research
 */
const classifyCanonicalSkillEvidence = (parsedResume) => {
  const { sections } = parsedResume;
  const skillsLines = sections.skills?.lines || [];
  const summaryLines = sections.summary?.lines || [];

  const nonLearningDeclaredText = [...skillsLines, ...summaryLines]
    .filter((l) => !LEARNING_INTENT_REGEX.test(l))
    .join("\n");
  const inventorySkills = extractSkills(skillsLines.filter((l) => !LEARNING_INTENT_REGEX.test(l)).join("\n"));
  const declaredSkills = new Set(extractSkills(nonLearningDeclaredText));
  const allDetected = extractSkills(parsedResume.text);

  const evidenceBySkill = new Map();
  for (const key of allDetected) {
    evidenceBySkill.set(key, {
      key,
      name: SKILLS[key]?.name || key,
      level: declaredSkills.has(key) ? "list_only" : "unrelated_only",
      supportingLines: 0,
    });
  }

  const entryBuckets = [
    ...(Array.isArray(parsedResume.experienceEntries)
      ? parsedResume.experienceEntries
      : segmentEntries(sections.experience?.lines || [])),
    ...(Array.isArray(parsedResume.projectEntries)
      ? parsedResume.projectEntries
      : segmentEntries(sections.projects?.lines || [])),
    ...(Array.isArray(parsedResume.researchEntries)
      ? parsedResume.researchEntries
      : segmentEntries(sections.research?.lines || [])),
  ];

  for (const entry of entryBuckets) {
    const entryIsSubstantive = isSubstantivePracticalEntry(entry);
    const entryTitle = entry.title || "";
    for (const rawLine of entry.lines || []) {
      const line = stripBulletPrefix(rawLine).trim();
      if (!line || LEARNING_INTENT_REGEX.test(line)) continue;

      const isTagLine = isTechStackLine(line, { entryTitle });
      const clauses = isTagLine ? [line] : splitSkillClauses(line);

      for (const clause of clauses) {
        const clauseSkills = extractSkills(clause);
        if (clauseSkills.length === 0) continue;

        const clauseLevel = classifyClauseLevel(clause, {
          isTagLine,
          isSubstantiveEntry: entryIsSubstantive,
        });

        for (const key of clauseSkills) {
          const current = evidenceBySkill.get(key);
          if (!current) continue;
          current.supportingLines += 1;
          if (SKILL_EVIDENCE_RANK[clauseLevel] > SKILL_EVIDENCE_RANK[current.level]) {
            current.level = clauseLevel;
          }
        }
      }
    }
  }

  return {
    inventorySkills,
    allDetected,
    skills: [...evidenceBySkill.values()],
  };
};

/**
 * Evaluates Practical Skill Evidence (20 points) without rewarding raw skill counts,
 * duplicated aliases, or keyword stuffing, and gracefully handles unfamiliar tech stacks.
 */
const assessPracticalSkillEvidence = (parsedResume) => {
  const { sections } = parsedResume;
  const hasSkillsHeading = parsedResume.parsedSections.foundSections.includes("skills");
  const skillsLines = sections.skills?.lines || [];
  const declaredItems = extractDeclaredSkillItems(parsedResume);
  const { inventorySkills, allDetected, skills } =
    classifyCanonicalSkillEvidence(parsedResume);

  const dictionarySize = Object.keys(SKILLS).length;
  const recognizedDeclaredCount = declaredItems.filter(
    (item) => extractSkills(item).length > 0
  ).length;
  const unfamiliarItems = declaredItems.filter(
    (item) => extractSkills(item).length === 0
  );

  // Detect when candidate predominantly lists non-dictionary technical stacks (e.g. VHDL, Elixir, COBOL)
  const hasMeaningfulUnfamiliarStack =
    declaredItems.length >= 2 &&
    allDetected.length === 0 &&
    unfamiliarItems.length >= 2;

  const partialDictionaryGap =
    unfamiliarItems.length >= 2 &&
    recognizedDeclaredCount < unfamiliarItems.length;

  // 1. skl_dedicated_inventory (5 pts) — rewards clear structured skill declaration, not length
  let inventoryPoints = 0;
  let inventoryStatus = STATUS.FAILED;
  if (hasSkillsHeading && (skillsLines.length >= 1 && (declaredItems.length >= 1 || inventorySkills.length >= 1))) {
    inventoryPoints = 5;
    inventoryStatus = STATUS.PASSED;
  } else if (allDetected.length >= 1 || declaredItems.length >= 1) {
    inventoryPoints = 3;
    inventoryStatus = STATUS.PARTIALLY_PASSED;
  }

  const inventoryCheck = createQualityCheck({
    id: "skl_dedicated_inventory",
    category: CATEGORY_META.PRACTICAL_SKILLS.id,
    maxWeight: CRITERIA_WEIGHTS.skl_dedicated_inventory,
    earnedPoints: inventoryPoints,
    status: inventoryStatus,
    evidence: hasSkillsHeading
      ? `Structured skills inventory detected (${declaredItems.length} listed item(s), ${inventorySkills.length} in canonical ${dictionarySize}-skill dictionary).`
      : `No dedicated Skills heading; ${allDetected.length} canonical skill(s) found inline.`,
    explanation:
      "Evaluates whether relevant technical tools/skills are clearly declared (scoring does not scale with raw count of listed skills).",
    recommendation:
      inventoryStatus === STATUS.PASSED
        ? null
        : "Include a clean, categorized Technical Skills section summarizing the tools used in your work.",
  });

  // Handle unfamiliar technology stacks conservatively instead of falsely assigning 0
  if (hasMeaningfulUnfamiliarStack) {
    const contextUnverified = createQualityCheck({
      id: "skl_practical_context",
      category: CATEGORY_META.PRACTICAL_SKILLS.id,
      maxWeight: CRITERIA_WEIGHTS.skl_practical_context,
      earnedPoints: 0,
      status: STATUS.UNVERIFIED,
      evidence: `Declared technologies (${unfamiliarItems.length} item(s)) lie outside CareerAI's ${dictionarySize}-entry canonical dictionary; canonical overlap is 0.`,
      explanation:
        "Cannot reliably judge contextual usage for unfamiliar external technologies without guessing from capitalized words.",
      recommendation:
        "Ensure each listed specialized technology is explicitly tied to implementation actions inside your Experience or Projects bullets.",
    });

    const alignUnverified = createQualityCheck({
      id: "skl_section_alignment",
      category: CATEGORY_META.PRACTICAL_SKILLS.id,
      maxWeight: CRITERIA_WEIGHTS.skl_section_alignment,
      earnedPoints: 0,
      status: STATUS.UNVERIFIED,
      evidence: `Skill cross-referencing skipped for non-dictionary technologies (${unfamiliarItems.length} declared item(s)).`,
      explanation: `Skill dictionary (${dictionarySize} canonical entries) does not cover the candidate's declared stack cleanly.`,
      recommendation: null,
    });

    return {
      checks: [inventoryCheck, contextUnverified, alignUnverified],
      dictionaryLimitationDisclosed: true,
      unfamiliarItemsCount: unfamiliarItems.length,
    };
  }

  // 2. skl_practical_context (10 pts)
  // Zero minimum skill count required: even 1-2 deeply supported skills earn full 10 pts!
  const detailedImplSkills = skills.filter((s) => s.level === "detailed_implementation");
  const clearContributionSkills = skills.filter((s) => s.level === "clear_contribution");
  const strongPracticalSkills = [...detailedImplSkills, ...clearContributionSkills];
  const projectAssocSkills = skills.filter((s) => s.level === "project_associated");
  const listOnlySkills = skills.filter((s) => s.level === "list_only");
  const mentionOnlySkills = skills.filter((s) => s.level === "mention_only");
  const unrelatedOnlySkills = skills.filter((s) => s.level === "unrelated_only");

  const practicalRatio =
    allDetected.length > 0 ? strongPracticalSkills.length / allDetected.length : 0;

  let contextPoints = 0;
  let contextStatus = STATUS.FAILED;

  if (allDetected.length === 0) {
    contextPoints = 0;
    contextStatus = STATUS.FAILED;
  } else if (
    strongPracticalSkills.length >= 1 &&
    (detailedImplSkills.length >= 1 || strongPracticalSkills.length >= 2) &&
    (practicalRatio >= 0.35 ||
      (allDetected.length <= 4 && strongPracticalSkills.length >= 1))
  ) {
    // Rewards quality & proportion of supported skills (1–2 deeply supported skills get 10/10!)
    contextPoints = 10;
    contextStatus = STATUS.PASSED;
  } else if (strongPracticalSkills.length >= 1) {
    contextPoints = 7;
    contextStatus = STATUS.PARTIALLY_PASSED;
  } else if (projectAssocSkills.length >= 1) {
    contextPoints = 5;
    contextStatus = STATUS.PARTIALLY_PASSED;
  } else if (mentionOnlySkills.length >= 1) {
    contextPoints = 3;
    contextStatus = STATUS.PARTIALLY_PASSED;
  }

  const contextCheck = createQualityCheck({
    id: "skl_practical_context",
    category: CATEGORY_META.PRACTICAL_SKILLS.id,
    maxWeight: CRITERIA_WEIGHTS.skl_practical_context,
    earnedPoints: contextPoints,
    status: contextStatus,
    evidence: `${detailedImplSkills.length} detailed implementation, ${clearContributionSkills.length} clear contribution, ${projectAssocSkills.length} project-associated, ${listOnlySkills.length} list-only, ${mentionOnlySkills.length} mention-only, ${unrelatedOnlySkills.length} unrelated/intent-only across ${skills.length} detected canonical skill(s) (${Math.round(practicalRatio * 100)}% active contribution coverage).${partialDictionaryGap ? ` Disclosed: ${unfamiliarItems.length} non-dictionary technology term(s) excluded from penalty.` : ""}`,
    explanation:
      "Distinguishes concrete implementation/contribution usage in projects/experience from substantive project tags, declared-only lists, and weak mentions without rewarding repeated keyword stuffing or requiring ≥3 distinct skills.",
    recommendation:
      contextStatus === STATUS.PASSED
        ? null
        : listOnlySkills.length > strongPracticalSkills.length
        ? "Substantiate listed skills by showing how you applied them in project or experience descriptions (or trim unsubstantiated buzzwords)."
        : "Tie technologies explicitly to actions and deliverables rather than listing them solely as tag lines.",
  });

  // 3. skl_section_alignment (5 pts)
  let alignPoints = 0;
  let alignStatus = STATUS.FAILED;
  const practicalDetected = [
    ...strongPracticalSkills,
    ...projectAssocSkills,
    ...mentionOnlySkills,
  ];
  const alignmentRatio =
    allDetected.length > 0 ? practicalDetected.length / allDetected.length : 0;

  if (allDetected.length === 0) {
    alignPoints = 0;
    alignStatus = STATUS.FAILED;
  } else if (
    hasSkillsHeading &&
    practicalDetected.length >= 1 &&
    alignmentRatio >= 0.35
  ) {
    alignPoints = 5;
    alignStatus = STATUS.PASSED;
  } else if (practicalDetected.length >= 1) {
    alignPoints = 3;
    alignStatus = STATUS.PARTIALLY_PASSED;
  }

  const alignCheck = createQualityCheck({
    id: "skl_section_alignment",
    category: CATEGORY_META.PRACTICAL_SKILLS.id,
    maxWeight: CRITERIA_WEIGHTS.skl_section_alignment,
    earnedPoints: alignPoints,
    status: alignStatus,
    evidence: `${practicalDetected.length}/${allDetected.length} detected canonical skill(s) appear in experience, project, or research sections (${displaySkills(practicalDetected.slice(0, 5).map((s) => s.key)).join(", ") || "none"}).`,
    explanation:
      "Evaluates consistency between skills claimed and technologies actually referenced in practical sections without inferring unstated frameworks.",
    recommendation:
      alignStatus === STATUS.PASSED
        ? null
        : "Keep your Skills list focused on technologies demonstrably reflected in your work or project descriptions.",
  });

  return {
    checks: [inventoryCheck, contextCheck, alignCheck],
    dictionaryLimitationDisclosed: partialDictionaryGap || unfamiliarItems.length > 0,
    unfamiliarItemsCount: unfamiliarItems.length,
  };
};

module.exports = {
  assessPracticalSkillEvidence,
  classifyCanonicalSkillEvidence,
  classifyClauseLevel,
  splitSkillClauses,
  isUnlinkedKeywordListClause,
  extractDeclaredSkillItems,
  SKILL_EVIDENCE_RANK,
};
