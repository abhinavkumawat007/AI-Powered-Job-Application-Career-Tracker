const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  createQualityCheck,
} = require("./resumeQualityConfig");
const { stripBulletPrefix } = require("./resumeContentParser");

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

// Strong qualitative engineering/academic impact requires an explicit engineering outcome or verification action
// (bare buzzwords like "JWT" or "API validation" without implementation/resolution context do not match)
const QUALITATIVE_DEPTH_REGEX =
  /\b(?:resolv(?:e|ed|ing)|fixed|eliminat(?:e|ed|ing)|prevent(?:ed|ing)|mitigat(?:e|ed|ing)|streamlined|unit\s+tests?|integration\s+tests?|automated\s+tests?|regression\s+(?:test\s+)?suites?|benchmark(?:ed|ing)?|compar(?:ed|ing)\s+(?:\d+\s+)?[a-z\s]{0,20}models?|peer[- ]reviewed|published|hackathon|winner|finalist|first\s+prize|deadlock|race\s+condition|deployed\s+(?:to|on|containerized)|(?:built|implemented|engineered|designed|ensured)\s+[^.]{0,50}\b(?:fault[- ]toleran\w*|graceful\s+degradation|leak[- ]free\s+(?:preprocessing|pipeline)|deterministic\s+scoring|automated\s+(?:[a-z]+\s+){0,2}(?:pipeline|validation|workflow|grading|testing)|rate[- ]?limit(?:ing)?))\b/i;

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

/**
 * Evaluates Achievements and Impact (20 points).
 * Allows freshers to achieve full 20/20 via strong qualitative outcomes without numbers;
 * deduplicates equivalent claims and rejects arbitrary numbers/IDs/versions.
 */
const assessAchievementsAndImpact = (parsedResume) => {
  const { sections } = parsedResume;
  const candidateLines = [
    ...(sections.experience?.lines || []),
    ...(sections.projects?.lines || []),
    ...(sections.research?.lines || []),
    ...(sections.achievements?.lines || []),
    ...(sections.publications?.lines || []),
  ];

  const uniqueLines = deduplicateAchievements(candidateLines);

  const outcomeLines = [];
  const impactDepthSignals = [];
  const seenMetrics = new Set();

  for (const line of uniqueLines) {
    const hasQualitative =
      QUALITATIVE_OUTCOME_REGEX.test(line) || ACTION_DELIVERABLE_REGEX.test(line);
    const metricClaim = extractMeaningfulMetricClaim(line);

    if (hasQualitative || metricClaim) {
      outcomeLines.push(line);
    }

    if (metricClaim && !seenMetrics.has(metricClaim)) {
      seenMetrics.add(metricClaim);
      impactDepthSignals.push({ type: "quantified", token: metricClaim, line });
    } else if (QUALITATIVE_DEPTH_REGEX.test(line)) {
      impactDepthSignals.push({ type: "qualitative_depth", token: "qualitative_outcome", line });
    }
  }

  // 1. ach_concrete_outcomes (10 pts)
  let outcomePoints = 0;
  let outcomeStatus = STATUS.FAILED;
  if (outcomeLines.length >= 2) {
    outcomePoints = 10;
    outcomeStatus = STATUS.PASSED;
  } else if (outcomeLines.length === 1) {
    outcomePoints = 5;
    outcomeStatus = STATUS.PARTIALLY_PASSED;
  }

  const outcomeCheck = createQualityCheck({
    id: "ach_concrete_outcomes",
    category: CATEGORY_META.ACHIEVEMENTS_IMPACT.id,
    maxWeight: CRITERIA_WEIGHTS.ach_concrete_outcomes,
    earnedPoints: outcomePoints,
    status: outcomeStatus,
    evidence: `Identified ${outcomeLines.length} unique candidate-reported outcome/deliverable statement(s) after deduplication.`,
    explanation:
      "Evaluates candidate-reported completed features, problem resolutions, reliability/testing mechanisms, or academic/research outcomes (numbers are not mandatory).",
    recommendation:
      outcomeStatus === STATUS.PASSED
        ? null
        : "Include specific outcomes such as shipped features, defects resolved, test suites added, or academic/research deliverables.",
  });

  // 2. ach_impact_evidence_depth (10 pts) — strong qualitative outcomes eligible for full 10 pts
  let depthPoints = 0;
  let depthStatus = STATUS.FAILED;
  if (impactDepthSignals.length >= 2) {
    depthPoints = 10;
    depthStatus = STATUS.PASSED;
  } else if (impactDepthSignals.length === 1) {
    depthPoints = 5;
    depthStatus = STATUS.PARTIALLY_PASSED;
  }

  const quantifiedCount = impactDepthSignals.filter((s) => s.type === "quantified").length;
  const qualDepthCount = impactDepthSignals.filter((s) => s.type === "qualitative_depth").length;

  const depthCheck = createQualityCheck({
    id: "ach_impact_evidence_depth",
    category: CATEGORY_META.ACHIEVEMENTS_IMPACT.id,
    maxWeight: CRITERIA_WEIGHTS.ach_impact_evidence_depth,
    earnedPoints: depthPoints,
    status: depthStatus,
    evidence: `${impactDepthSignals.length} unique impact depth signal(s) (${quantifiedCount} metric-backed, ${qualDepthCount} strong qualitative engineering/academic outcomes; numbers filtered for IDs/versions/dates). Claims are candidate-reported and unverified.`,
    explanation:
      "Evaluates candidate-reported impact depth from measurable metrics or rigorous qualitative engineering/research outcomes while rejecting unrelated numbers and duplicate claims.",
    recommendation:
      depthStatus === STATUS.PASSED
        ? null
        : "Support key bullets with concrete engineering impact such as bugs/bottlenecks resolved, testing coverage, or verified metrics.",
  });

  return [outcomeCheck, depthCheck];
};

module.exports = {
  assessAchievementsAndImpact,
  deduplicateAchievements,
  extractMeaningfulMetricClaim,
  mergeWrappedLines,
};
