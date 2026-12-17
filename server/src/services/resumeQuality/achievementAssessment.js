const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  roundTwo,
  createQualityCheck,
} = require("./resumeQualityConfig");
const { stripBulletPrefix, segmentEntries } = require("./resumeContentParser");
const {
  analyzeSentenceTriad,
  isKeywordSoupOrTagLine,
} = require("./experienceAssessment");

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "in", "on", "of", "for", "to", "with", "using",
  "by", "from", "at", "as", "into", "via", "that", "this", "was", "were", "is",
  "our", "their", "system", "application", "project",
]);

const normalizeTokens = (text) => {
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9%\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    // Lightweight morphological normalization for paraphrase deduplication
    .map((w) => w.replace(/(?:ing|ed|es|s)$/, ""));
  return new Set(words);
};

const overlapCoefficient = (setA, setB) => {
  const minSize = Math.min(setA.size, setB.size);
  if (minSize === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  return intersection / minSize;
};

const normalizeAchievementUnicode = (text) =>
  String(text || "")
    .replace(/\u00a0/g, " ")
    .replace(/²/g, "^2")
    .replace(/[−–—]/g, "-");

/**
 * Merges PDF line-wrapped continuations onto the preceding bullet or sentence
 * so metrics/outcomes split across adjacent lines retain their engineering context.
 */
const mergeWrappedLines = (lines = []) => {
  const merged = [];
  for (const raw of lines) {
    const trimmed = normalizeAchievementUnicode(raw).trim();
    if (!trimmed) continue;

    const isBullet = /^[-•●▪◦*→►]\s+/.test(trimmed);
    const isMetaLine = /^(?:tech(?:\s*stack)?|tools?|role|environment|duration)\s*:/i.test(trimmed);
    const looksLikeEntryHeader =
      !isBullet &&
      (/[|—]|\s-\s/.test(trimmed) || /\b(?:19|20)\d{2}\b|\b(?:present|current|ongoing|expected)\b/i.test(trimmed)) &&
      trimmed.split(/\s+/).length <= 16;

    if (
      merged.length > 0 &&
      !isBullet &&
      !isMetaLine &&
      !looksLikeEntryHeader
    ) {
      const prev = merged[merged.length - 1];
      const prevBody = stripBulletPrefix(prev);
      const prevIsHeader =
        !/^[-•●▪◦*→►]\s+/.test(prev) &&
        (/[|]/.test(prevBody) || /\b(?:19|20)\d{2}\b/.test(prevBody)) &&
        prevBody.split(/\s+/).length <= 14;
      if (!prevIsHeader && !/[.!?]$/.test(prevBody)) {
        merged[merged.length - 1] = `${prev} ${trimmed}`;
        continue;
      }
    }

    merged.push(trimmed);
  }
  return merged;
};

/**
 * Deduplicates equivalent or lightly paraphrased achievements conservatively.
 */
const deduplicateAchievements = (lines = []) => {
  const unique = [];
  const tokenSets = [];

  for (const raw of mergeWrappedLines(lines)) {
    const clean = stripBulletPrefix(raw);
    if (!clean) continue;
    const tokens = normalizeTokens(clean);
    if (tokens.size < 3) continue;

    // Overlap coefficient >= 0.70 catches paraphrased duplicates even with extra tail words
    const isDup = tokenSets.some((prev) => overlapCoefficient(prev, tokens) >= 0.7);
    if (isDup) continue;

    tokenSets.push(tokens);
    unique.push(clean);
  }
  return unique;
};

// Strip non-achievement numbers (versions, dates, IDs, GPAs, ports) before checking impact metrics
const stripNoiseNumericTokens = (line) =>
  String(line || "")
    // Version tags: v2.1.0, React 18, Python 3.11, ES6, HTTP/2, HTTP 503
    .replace(/\b(?:v\d+(?:\.\d+)*|(?:react|node(?:\.js)?|python|java|angular|vue|next(?:\.js)?|postgres(?:ql)?|mysql|php|http|es|jdk)\s*\d+(?:\.\d+)*)\b/gi, " ")
    // Dates / Years
    .replace(/\b(?:0?[1-9]|1[0-2])\/(?:19|20)\d{2}\b|\b(?:19|20)\d{2}\b/g, " ")
    // Roll/Reg/Certificate IDs, phone numbers, ports
    .replace(/\b(?:reg(?:istration)?|roll|id|cert(?:ificate)?|employee|emp|ticket|pr|issue|port)\s*(?:no\.?|number|#|:)?\s*[a-z0-9-]*\d{3,}[a-z0-9-]*/gi, " ")
    .replace(/\b\d{7,}\b/g, " ")
    // CGPA / GPA / percentage marks in school
    .replace(/\b(?:cgpa|gpa|sgpa)\s*(?:of|:)?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+)?/gi, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:\/\s*(?:4|10)|cgpa|gpa)\b/gi, " ");

// Concrete qualitative deliverables, completed features, reliability/testing/research/academic outcomes
const QUALITATIVE_OUTCOME_REGEX =
  /\b(?:completed|delivered|shipped|launched|published|deployed|open[- ]sourced|automated|eliminat(?:e|ed|ing)|resolv(?:e|ed|ing)|fixed|prevent(?:ed|ing)|mitigated|streamlined|validated|benchmarked|evaluat(?:e|ed|ing)|compar(?:e|ed|ing)|peer[- ]reviewed|winner|finalist|runner[- ]up|first\s+prize|hackathon|scholarship|dean's\s+list|merit\s+award|top\s+\d+%|regression\s+(?:test\s+)?suites?|automated\s+tests?|unit\s+tests?|integration\s+tests?|fault[- ]toleran\w*|graceful\s+degradation|zero[- ]downtime|deterministic\s+(?:scoring|evaluation)|leak[- ]free\s+(?:preprocessing|pipeline)|deadlock|race\s+condition|memory\s+leak|role[- ]based\s+access)\b/i;

const ACTION_DELIVERABLE_REGEX =
  /\b(?:built|implemented|designed|engineered|developed|created|evaluated|compared|trained)\s+(?:an?\s+)?(?:end[- ]to[- ]end|full[- ]stack|automated|fault[- ]tolerant|role[- ]based|searchable|real[- ]time|deterministic|leak[- ]free|regression|classification)\s+[a-z0-9\s-]{3,45}/i;

// Valid quantified impact requires an impact verb/noun + reasonable metric unit
const IMPACT_VERB_OR_NOUN_REGEX =
  /\b(?:reduced|decreased|cut|improved|increased|accelerated|sped\s+up|saved|lowered|maintained|achieved|passed|covered|process(?:ed|ing)|served|handled|automated|evaluat(?:ed|ing)|compar(?:ed|ing)|benchmarked|trained|validated|predicted|latency|response\s+time|load\s+time|build\s+time|bundle\s+size|uptime|availability|accuracy|r\^2|r2|rmse|mae|mse|mape|roc[- ]?auc|f1(?:-?score)?|precision|recall|test\s+coverage|coverage|queries|requests|users|students|records|tests|cases|models|pipelines|teams|citations|endpoints|retries)\b/i;

// Prefix-label ML/statistical metrics e.g. "R^2 = 0.8552", "RMSE: 0.14", "accuracy of 94.5%"
const PREFIX_METRIC_REGEX =
  /\b(r\^2|r2|rmse|mae|mse|mape|roc[- ]?auc|auc|f1(?:\s*-?\s*score)?|accuracy|precision|recall)\s*(?:=|:|of)\s*(\d+(?:\.\d+)?)\s*(%|percent)?(?=\s|$|[,.;:!?)/])/gi;

// Note: allow comma-separated counts (45,000+), up to 2 optional adjective words ("20 automated tests", "45,000+ daily billing records")
const METRIC_VALUE_REGEX =
  /\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\+?\s*(?:[a-z][a-z-]{1,18}\s+){0,2}(%|percent|ms|s|sec|seconds|minutes|hrs|hours|x|times|users|students|records|requests|endpoints|routes|tests?|test\s+cases?|cases|models?|pipelines?|components|pages|mb|kb|gb)(?=\s|$|[,.;:!?)/])/gi;

// Strong qualitative engineering/academic impact requires an explicit engineering outcome,
// verification, or active non-passive deliverable mechanism paired with a real method
// (bare generic "tested the application and fixed bugs" and passive "that uses JWT..." earn 0).
const NAMED_PROBLEM_OR_TEST_REGEX =
  /\b(?:unit\s+tests?|integration\s+tests?|automated\s+tests?|regression\s+(?:test\s+)?suites?|e2e|end[- ]to[- ]end\s+tests?|race\s+condition|deadlock|memory\s+leak|timeout|bottleneck|n\+1|data\s+leakage|stale\s+state|unauthorized\s+access|cve|vulnerability)\b/i;

const PASSIVE_TECH_CLAUSE_REGEX =
  /\bthat\s+(?:uses?|includes?|has|contains?|runs?\s+on)\b/i;

const DELIVERABLE_MECHANISM_OR_VERIFICATION_REGEX =
  /\b(?:validated|benchmarked|evaluated\s+(?:[a-z0-9-]+\s+){0,2}(?:models?|algorithms?)|trained\s+and\s+validated|row[- ]level\s+security|offline\s+fallback|email\s+verification|real[- ]time\s+(?:[a-z]+\s+){0,2}(?:sync|collaboration)|workflow\s+engine|task\s+scheduler|dependency\s+graph|access\s+control|rate[- ]?limit(?:ing)?|pagination|composite\s+index(?:ing)?|event\s+sync|schema\s+validation|ci\/cd)\b/i;

const QUALITATIVE_DEPTH_REGEX =
  /\b(?:resolv(?:e|ed|ing)|fixed|eliminat(?:e|ed|ing)|prevent(?:ed|ing)|mitigat(?:e|ed|ing)|streamlined|unit\s+tests?|integration\s+tests?|automated\s+tests?|regression\s+(?:test\s+)?suites?|benchmark(?:ed|ing)?|compar(?:ed|ing)\s+(?:\d+\s+)?[a-z\s]{0,20}models?|peer[- ]reviewed|published|hackathon|winner|finalist|first\s+prize|deadlock|race\s+condition|deployed\s+(?:to|on|containerized)|(?:built|implemented|engineered|designed|ensured)\s+[^.]{0,50}\b(?:fault[- ]toleran\w*|graceful\s+degradation|leak[- ]free\s+(?:preprocessing|pipeline)|deterministic\s+scoring|automated\s+(?:[a-z]+\s+){0,2}(?:pipeline|validation|workflow|grading|testing)|rate[- ]?limit(?:ing)?))\b/i;

const isGenericVagueTestOrBugfix = (line, triad, metricClaim) =>
  /\b(?:fixed|resolved|tested|debugged)\b/i.test(line) &&
  !triad.hasMethod &&
  !metricClaim &&
  !NAMED_PROBLEM_OR_TEST_REGEX.test(line) &&
  !triad.hasReasonOrOutcome;

const hasConsistentImpactDepth = (line, triad, metricClaim) => {
  if (!triad.isRealSentence || !triad.hasAction) return false;
  if (isGenericVagueTestOrBugfix(line, triad, metricClaim)) return false;
  if (/\b(?:peer[- ]reviewed|published|hackathon|winner|finalist|first\s+prize)\b/i.test(line)) {
    return true;
  }
  if (!triad.hasMethod && !NAMED_PROBLEM_OR_TEST_REGEX.test(line)) return false;
  if (PASSIVE_TECH_CLAUSE_REGEX.test(line) && !triad.hasReasonOrOutcome) return false;

  if (QUALITATIVE_DEPTH_REGEX.test(line)) return true;
  if (DELIVERABLE_MECHANISM_OR_VERIFICATION_REGEX.test(line)) return true;
  if (
    triad.hasFullTriad &&
    (QUALITATIVE_OUTCOME_REGEX.test(line) || ACTION_DELIVERABLE_REGEX.test(line))
  ) {
    return true;
  }
  return false;
};

/**
 * Extracts validated-looking impact metric tokens while filtering dates, versions, IDs, GPAs,
 * and implausible hype percentages (>100% reduction/accuracy or bare numbers without context).
 */
const extractMeaningfulMetricClaim = (line) => {
  const cleaned = stripNoiseNumericTokens(normalizeAchievementUnicode(line));
  if (!IMPACT_VERB_OR_NOUN_REGEX.test(cleaned)) return null;

  let match;
  PREFIX_METRIC_REGEX.lastIndex = 0;
  while ((match = PREFIX_METRIC_REGEX.exec(cleaned)) !== null) {
    const label = match[1].toLowerCase();
    const val = Number(match[2]);
    const pct = match[3] ? "%" : "";
    if (!Number.isFinite(val) || val <= 0) continue;
    // Bounded ML score checks (R^2, F1, AUC <= 1.0 unless expressed as % <= 100)
    if (/^(?:r\^2|r2|f1|roc[- ]?auc|auc)/.test(label) && !pct && val > 1.0) continue;
    if (pct && val > 100) continue;
    return `${label}=${match[2]}${pct}`;
  }

  METRIC_VALUE_REGEX.lastIndex = 0;
  while ((match = METRIC_VALUE_REGEX.exec(cleaned)) !== null) {
    const val = Number(String(match[1]).replace(/,/g, ""));
    const unit = (match[2] || "").toLowerCase();
    if (!Number.isFinite(val) || val <= 0 || !unit) continue;

    if (
      (unit === "%" || unit === "percent") &&
      val > 100 &&
      /\b(?:reduced|reduction|cut|uptime|availability|accuracy|coverage|pass(?:ed)?)\b/i.test(
        cleaned
      )
    ) {
      continue;
    }
    if ((unit === "%" || unit === "percent") && val >= 500) {
      continue;
    }
    if (unit === "x" && val > 100) {
      continue;
    }

    return `${match[1]} ${unit}`;
  }
  return null;
};

const scoreEntryAchievements = (entry) => {
  const titleClean = stripBulletPrefix(entry?.title || "").trim();
  const bodyRaw = (entry?.lines || [])
    .map(stripBulletPrefix)
    .map((l) => l.trim())
    .filter((l) => l && l !== titleClean);

  const uniqueLines = deduplicateAchievements(
    bodyRaw.length > 0 ? bodyRaw : titleClean ? [titleClean] : []
  );

  let outcomeTriadCount = 0;
  let partialOutcomeCount = 0;
  let realSentenceCount = 0;
  const depthSignals = [];
  const seenMetrics = new Set();

  for (const line of uniqueLines) {
    if (isKeywordSoupOrTagLine(line, { entryTitle: titleClean })) continue;

    const triad = analyzeSentenceTriad(line, { entryTitle: titleClean });
    if (!triad.isRealSentence) continue;
    realSentenceCount += 1;

    const metricClaim = extractMeaningfulMetricClaim(line);
    const isGenericVague = isGenericVagueTestOrBugfix(line, triad, metricClaim);
    const hasQualitative =
      !isGenericVague &&
      (QUALITATIVE_OUTCOME_REGEX.test(line) ||
        ACTION_DELIVERABLE_REGEX.test(line) ||
        DELIVERABLE_MECHANISM_OR_VERIFICATION_REGEX.test(line));
    const hasDepth = hasConsistentImpactDepth(line, triad, metricClaim);

    if (triad.hasFullTriad && (hasQualitative || metricClaim || hasDepth)) {
      outcomeTriadCount += 1;
    } else if (triad.hasAction && (hasQualitative || metricClaim || hasDepth)) {
      partialOutcomeCount += 1;
    }

    if (triad.hasAction && metricClaim && !seenMetrics.has(metricClaim)) {
      seenMetrics.add(metricClaim);
      depthSignals.push({ type: "quantified", token: metricClaim, isFullTriad: triad.hasFullTriad });
      if (hasDepth && triad.hasFullTriad) {
        depthSignals.push({ type: "qualitative_depth", token: "qualitative_outcome", isFullTriad: true });
      }
    } else if (hasDepth) {
      depthSignals.push({ type: "qualitative_depth", token: "qualitative_outcome", isFullTriad: triad.hasFullTriad });
    }
  }

  let outcomeScore = 0;
  if (
    outcomeTriadCount >= 2 ||
    (outcomeTriadCount >= 1 && partialOutcomeCount >= 1) ||
    (outcomeTriadCount >= 1 && outcomeTriadCount === realSentenceCount)
  ) {
    outcomeScore = 10;
  } else if (outcomeTriadCount === 1) {
    outcomeScore = 7;
  } else if (partialOutcomeCount >= 2) {
    outcomeScore = 7;
  } else if (partialOutcomeCount === 1) {
    outcomeScore = 4;
  }

  let depthScore = 0;
  if (depthSignals.length >= 2 || (depthSignals.length === 1 && depthSignals[0].isFullTriad && realSentenceCount === 1)) {
    depthScore = 10;
  } else if (depthSignals.length === 1) {
    depthScore = depthSignals[0].isFullTriad ? 7 : 5;
  }

  return {
    outcomeScore,
    depthScore,
    outcomeCount: outcomeTriadCount + partialOutcomeCount,
    quantifiedCount: depthSignals.filter((s) => s.type === "quantified").length,
    qualDepthCount: depthSignals.filter((s) => s.type === "qualitative_depth").length,
  };
};

/**
 * Evaluates Achievements and Impact (20 points) by scoring each project/role
 * entry separately and averaging across evaluated entries. Requires real sentences
 * with action + method + reason/trade-off/outcome for full credit; keyword soup earns 0.
 */
const assessAchievementsAndImpact = (parsedResume) => {
  const {
    sections,
    experienceEntries = [],
    projectEntries = [],
    researchEntries = [],
  } = parsedResume;

  let entriesToScore = [...experienceEntries, ...projectEntries, ...researchEntries];
  const standaloneLines = [
    ...(sections.achievements?.lines || []),
    ...(sections.publications?.lines || []),
  ].filter(Boolean);

  if (entriesToScore.length === 0) {
    const fallbackLines = [
      ...(sections.experience?.lines || []),
      ...(sections.projects?.lines || []),
      ...(sections.research?.lines || []),
      ...standaloneLines,
    ].filter(Boolean);
    if (fallbackLines.length > 0) {
      entriesToScore = segmentEntries(fallbackLines);
    }
  }

  if (entriesToScore.length === 0) {
    const emptyOutcome = createQualityCheck({
      id: "ach_concrete_outcomes",
      category: CATEGORY_META.ACHIEVEMENTS_IMPACT.id,
      maxWeight: CRITERIA_WEIGHTS.ach_concrete_outcomes,
      earnedPoints: 0,
      status: STATUS.FAILED,
      evidence: "No project or role entries present to evaluate outcomes.",
      explanation:
        "Evaluates candidate-reported outcomes inside real sentences combining action, method, and reason or outcome (numbers optional).",
      recommendation:
        "Include specific deliverables, resolved problems, or test suites in complete project/role sentences.",
    });
    const emptyDepth = createQualityCheck({
      id: "ach_impact_evidence_depth",
      category: CATEGORY_META.ACHIEVEMENTS_IMPACT.id,
      maxWeight: CRITERIA_WEIGHTS.ach_impact_evidence_depth,
      earnedPoints: 0,
      status: STATUS.FAILED,
      evidence: "No project or role entries present to evaluate impact depth.",
      explanation:
        "Evaluates candidate-reported impact depth in real sentences while rejecting keyword soup and unrelated numbers.",
      recommendation:
        "Support key bullets with concrete engineering impact, trade-offs resolved, or verified metrics.",
    });
    return [emptyOutcome, emptyDepth];
  }

  const perEntry = entriesToScore.map(scoreEntryAchievements);
  const n = perEntry.length;

  let outcomePoints = roundTwo(
    perEntry.reduce((sum, e) => sum + e.outcomeScore, 0) / n
  );
  let depthPoints = roundTwo(
    perEntry.reduce((sum, e) => sum + e.depthScore, 0) / n
  );

  // Respect explicit non-soup academic awards / publications alongside projects without letting keyword soup inflate
  const uniqueStandalone = deduplicateAchievements(standaloneLines).filter(
    (l) => !isKeywordSoupOrTagLine(l) && (QUALITATIVE_OUTCOME_REGEX.test(l) || extractMeaningfulMetricClaim(l))
  );
  if (uniqueStandalone.length > 0 && outcomePoints > 0 && outcomePoints < 10) {
    outcomePoints = Math.min(10, roundTwo(outcomePoints + 1));
  }

  const totalOutcomes = perEntry.reduce((s, e) => s + e.outcomeCount, 0) + uniqueStandalone.length;
  const quantifiedCount = perEntry.reduce((s, e) => s + e.quantifiedCount, 0);
  const qualDepthCount = perEntry.reduce((s, e) => s + e.qualDepthCount, 0);

  const outcomeStatus =
    outcomePoints >= 8.5 ? STATUS.PASSED : outcomePoints > 0 ? STATUS.PARTIALLY_PASSED : STATUS.FAILED;
  const depthStatus =
    depthPoints >= 8.5 ? STATUS.PASSED : depthPoints > 0 ? STATUS.PARTIALLY_PASSED : STATUS.FAILED;

  const outcomeCheck = createQualityCheck({
    id: "ach_concrete_outcomes",
    category: CATEGORY_META.ACHIEVEMENTS_IMPACT.id,
    maxWeight: CRITERIA_WEIGHTS.ach_concrete_outcomes,
    earnedPoints: outcomePoints,
    status: outcomeStatus,
    evidence: `Scored ${n} entry/entries separately (avg ${outcomePoints}/10); identified ${totalOutcomes} candidate-reported real-sentence outcome statement(s).`,
    explanation:
      "Evaluates candidate-reported outcomes inside real sentences with action, method, and reason/trade-off/outcome (numbers not mandatory; keyword lists earn 0).",
    recommendation:
      outcomeStatus === STATUS.PASSED
        ? null
        : "Include specific outcomes such as shipped features, defects resolved, or test suites written as real sentences.",
  });

  const depthCheck = createQualityCheck({
    id: "ach_impact_evidence_depth",
    category: CATEGORY_META.ACHIEVEMENTS_IMPACT.id,
    maxWeight: CRITERIA_WEIGHTS.ach_impact_evidence_depth,
    earnedPoints: depthPoints,
    status: depthStatus,
    evidence: `Averaged across ${n} entry/entries (${depthPoints}/10): ${quantifiedCount} metric-backed, ${qualDepthCount} qualitative engineering/academic outcome(s) in real sentences (claims candidate-reported).`,
    explanation:
      "Evaluates candidate-reported impact depth inside real sentences while ignoring keyword soup, bare buzzwords, and unrelated numbers.",
    recommendation:
      depthStatus === STATUS.PASSED
        ? null
        : "Support bullets in each entry with concrete engineering impact such as bottlenecks/bugs resolved, testing suites, or verified metrics.",
  });

  return [outcomeCheck, depthCheck];
};

module.exports = {
  assessAchievementsAndImpact,
  deduplicateAchievements,
  extractMeaningfulMetricClaim,
  mergeWrappedLines,
};
