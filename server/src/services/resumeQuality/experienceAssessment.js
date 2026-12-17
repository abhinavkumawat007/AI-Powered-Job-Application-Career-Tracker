const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  CAREER_STAGE,
  createQualityCheck,
} = require("./resumeQualityConfig");
const { extractSkills } = require("../../utils/skillUtils");
const {
  redactSensitiveText,
  stripBulletPrefix,
  segmentEntries,
} = require("./resumeContentParser");

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "in", "on", "of", "for", "to", "with", "using",
  "by", "from", "at", "as", "into", "via", "that", "this", "was", "were", "is",
]);

const signatureOfLine = (line) => {
  const tokens = String(line || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
  return [...new Set(tokens)].slice(0, 12).join(" ");
};

const deduplicateLines = (lines = []) => {
  const seen = new Set();
  const unique = [];
  for (const raw of lines) {
    const clean = stripBulletPrefix(raw);
    if (!clean) continue;
    const sig = signatureOfLine(clean);
    if (!sig || seen.has(sig)) continue;
    seen.add(sig);
    unique.push(clean);
  }
  return unique;
};

// Concrete scope/purpose phrases paired with actual systems, modules, or workflows
const CONCRETE_SCOPE_REGEX =
  /\b(?:built|developed|engineered|designed|architected|implemented|created|launched|maintained|migrated|refactored|delivered|researched|constructed|led\s+development\s+of)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:platform|application|app|system|service|api|apis|backend|frontend|dashboard|portal|pipeline|module|engine|workflow|database|schema|microservice|cli|tool|script|interface|ui|authentication|authorization|tracker|chatbot|model|classifier|compiler|interpreter|extension|plugin|library|sdk)\b/i;

const GENERIC_STUB_REGEX =
  /^(?:worked\s+on|helped\s+with|assisted\s+in|did\s+coding\s+for|made\s+a?\s*project|participated\s+in|learned\s+about|responsible\s+for\s+(?:tasks|coding|work|projects?))\b/i;

// Individual/team technical responsibility verbs + concrete noun/action
const CONTRIBUTION_REGEX =
  /\b(?:implemented|engineered|architected|designed|developed|built|integrated|refactored|optimized|automated|configured|wrote|tested|debugged|resolved|migrated|deployed|containerized|secured|validated|structured|modeled|analyzed|authored|coordinated|maintained|owned)\s+(?:[a-z0-9+#./-]+\s+){1,6}[a-z0-9+#.-]+/i;

// Concrete non-dictionary technical methods & engineering concepts (so non-AI/non-cloud stacks still score fairly)
const METHOD_TERM_REGEX =
  /\b(?:rest(?:ful)?\s*api|graphql|grpc|websocket|mvc|mvvm|clean\s+architecture|microservices?|monolith|state\s+management|pagination|indexing|caching|transactions?|migrations?|normalization|role[- ]based\s+access|rbac|oauth|session\s+management|webhook|rate\s+limit(?:ing)?|cron|queue|worker|unit\s+test(?:ing|s)?|integration\s+test(?:ing|s)?|end[- ]to[- ]end|e2e|tdd|regression|ci\/cd|responsive\s+design|accessibility|ssr|seo|etl|data\s+cleaning|feature\s+engineering|cross[- ]validation|regression\s+modeling|classification|cli|socket|multithreading|concurrency|async(?:hronous)?)\b/i;

// 4 distinct dimensions of technical depth
const DEPTH_DIMENSIONS = {
  architecture:
    /\b(?:schema|data\s+model|er\s+diagram|architecture|state\s+machine|pipeline|index(?:ing)?|query\s+plan|normalization|foreign\s+key|pagination|middleware|webhook|event[- ]driven|message\s+queue|worker|concurrency|thread\s+pool)\b/i,
  securityReliability:
    /\b(?:jwt|oauth|rbac|bcrypt|hash(?:ing|ed)?|encrypt(?:ion|ed)|sanitiz(?:e|ation)|input\s+validation|csrf|cors|rate[- ]limit|timeout|abortcontroller|fallback|retry|circuit\s+breaker|fault[- ]toleran|idempoten|deadlock|error\s+handling|rollback)\b/i,
  performanceDebugging:
    /\b(?:latency|bottleneck|throughput|p95|p99|cache|caching|memoiz|lazy\s+load|bundle\s+size|query\s+optimization|memory\s+leak|race\s+condition|profil(?:e|ing)|refactor(?:ed|ing)?|n\+1|cold\s+start|debounc)\b/i,
  testingDelivery:
    /\b(?:unit\s+test|integration\s+test|regression\s+test|mock(?:ed|ing)?|fixture|e2e|coverage|ci\/cd|automated\s+build|docker|container|staging|benchmark|load\s+test|monitoring|telemetry|structured\s+logging)\b/i,
};

const HYPE_ONLY_REGEX =
  /\b(?:world[- ]class|revolutionary|cutting[- ]edge|industry[- ]leading|best[- ]in[- ]class|production[- ]grade|unmatched|next[- ]gen)\b/i;

/**
 * Evaluates Experience and Project Descriptions (25 points).
 * Prioritizes evidence quality, technical depth, and concrete contributions
 * over raw entry count; adapts expectations neutrally by career stage.
 */
const assessExperienceAndProjects = (parsedResume) => {
  const {
    sections,
    experienceEntries,
    projectEntries,
    careerStage,
  } = parsedResume;

  const expLines = sections.experience?.lines || [];
  const projLines = sections.projects?.lines || [];

  // Select evidence pool according to career stage without double-penalizing missing optional track
  let scopedLines = [];
  let entryCount = 0;

  if (careerStage.stage === CAREER_STAGE.EXPERIENCED) {
    // Experienced candidates need NOT list personal projects when work entries demonstrate capability
    scopedLines = expLines.length > 0 ? [...expLines, ...projLines] : [...projLines];
    entryCount = experienceEntries.length > 0 ? experienceEntries.length : projectEntries.length;
  } else if (careerStage.stage === CAREER_STAGE.EARLY_CAREER) {
    // Early-career candidates are evaluated fairly on projects + internships/research
    scopedLines = [...projLines, ...expLines];
    entryCount = projectEntries.length + experienceEntries.length;
  } else {
    scopedLines = [...expLines, ...projLines];
    entryCount = experienceEntries.length + projectEntries.length;
  }

  // Filter out pure header lines that carry only titles/dates from line-level quality counts
  const rawEntries = [
    ...(experienceEntries || []),
    ...(projectEntries || []),
  ];
  const uniqueDescriptiveLines = deduplicateLines(scopedLines);

  const stageNote =
    careerStage.stage === CAREER_STAGE.EXPERIENCED
      ? "Experienced profile evaluated primarily on practical roles (personal projects optional)."
      : careerStage.stage === CAREER_STAGE.EARLY_CAREER
      ? "Early-career profile evaluated fairly on projects and internships without full-time penalty."
      : "Neutral evaluation across available practical experience and project entries.";

  if (uniqueDescriptiveLines.length === 0) {
    const emptyReason =
      "No experience or project descriptions were found to evaluate.";
    const rec =
      careerStage.stage === CAREER_STAGE.EARLY_CAREER
        ? "Add at least one academic, personal, or internship project detailing what you built, your contributions, and tools used."
        : "Add role or project entries describing scope, your contributions, tools used, and technical decisions.";

    return [
      createQualityCheck({
        id: "exp_purpose_scope",
        category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
        maxWeight: CRITERIA_WEIGHTS.exp_purpose_scope,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: emptyReason,
        explanation: `${stageNote} No experience or project entries present.`,
        recommendation: rec,
      }),
      createQualityCheck({
        id: "exp_responsibilities",
        category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
        maxWeight: CRITERIA_WEIGHTS.exp_responsibilities,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: emptyReason,
        explanation: "Cannot verify personal or technical contributions without entries.",
        recommendation:
          "Describe specific modules, features, or workflows you designed, implemented, or tested.",
      }),
      createQualityCheck({
        id: "exp_methods_tools",
        category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
        maxWeight: CRITERIA_WEIGHTS.exp_methods_tools,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: emptyReason,
        explanation: "No technologies or methodologies linked to project/role work.",
        recommendation:
          "Connect specific frameworks, languages, databases, or engineering practices directly to your deliverables.",
      }),
      createQualityCheck({
        id: "exp_technical_depth",
        category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
        maxWeight: CRITERIA_WEIGHTS.exp_technical_depth,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: emptyReason,
        explanation: "No technical challenges, architecture decisions, or verification mechanisms described.",
        recommendation:
          "Highlight architectural decisions, edge cases handled, performance fixes, or testing approaches.",
      }),
    ];
  }

  // 1. exp_purpose_scope (6 pts) — single substantial project/role eligible for full 6 pts
  const concreteScopeLines = uniqueDescriptiveLines.filter(
    (l) => !GENERIC_STUB_REGEX.test(l) && CONCRETE_SCOPE_REGEX.test(l)
  );
  const informativeNonGenericLines = uniqueDescriptiveLines.filter(
    (l) => !GENERIC_STUB_REGEX.test(l) && l.split(/\s+/).length >= 6
  );

  let scopePoints = 0;
  let scopeStatus = STATUS.FAILED;
  if (
    concreteScopeLines.length >= 2 ||
    (concreteScopeLines.length >= 1 && informativeNonGenericLines.length >= 2)
  ) {
    scopePoints = 6;
    scopeStatus = STATUS.PASSED;
  } else if (concreteScopeLines.length === 1 || informativeNonGenericLines.length >= 1) {
    scopePoints = 3;
    scopeStatus = STATUS.PARTIALLY_PASSED;
  }

  const scopeCheck = createQualityCheck({
    id: "exp_purpose_scope",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_purpose_scope,
    earnedPoints: scopePoints,
    status: scopeStatus,
    evidence: `${concreteScopeLines.length} concrete scope/functionality statement(s) across ${entryCount || 1} unique entry/entries.`,
    explanation: `${stageNote} Evaluates whether descriptions communicate clear system purpose and implemented functionality rather than generic titles.`,
    recommendation:
      scopeStatus === STATUS.PASSED
        ? null
        : "Clarify each project or role's concrete purpose and implemented features rather than listing generic project titles.",
  });

  // 2. exp_responsibilities (7 pts) — single strong role/project with >=2 contribution details gets full 7 pts
  const contributionLines = uniqueDescriptiveLines.filter(
    (l) => !GENERIC_STUB_REGEX.test(l) && CONTRIBUTION_REGEX.test(l)
  );

  let respPoints = 0;
  let respStatus = STATUS.FAILED;
  if (contributionLines.length >= 2) {
    respPoints = 7;
    respStatus = STATUS.PASSED;
  } else if (contributionLines.length === 1) {
    respPoints = 4;
    respStatus = STATUS.PARTIALLY_PASSED;
  }

  const respSample = contributionLines[0]
    ? redactSensitiveText(contributionLines[0]).slice(0, 110)
    : "No specific contribution statements detected.";

  const respCheck = createQualityCheck({
    id: "exp_responsibilities",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_responsibilities,
    earnedPoints: respPoints,
    status: respStatus,
    evidence: `${contributionLines.length} specific contribution line(s) detected (${respSample}).`,
    explanation:
      "Evaluates clarity of concrete responsibilities and implementation actions without assuming solo authorship unless stated.",
    recommendation:
      respStatus === STATUS.PASSED
        ? null
        : "State specifically what modules, APIs, workflows, or analyses you implemented or maintained.",
  });

  // 3. exp_methods_tools (6 pts) — evaluates active tools/methods inside descriptive statements
  const activeMethodLines = uniqueDescriptiveLines.filter((l) => {
    const isTagOnlyLine = /^(?:tech(?:nologies)?\s*stack|tools?|skills?\s*used)\s*:/i.test(l);
    if (isTagOnlyLine) return false;
    const hasSkill = extractSkills(l).length > 0;
    const hasMethod = METHOD_TERM_REGEX.test(l);
    return (hasSkill || hasMethod) && l.split(/\s+/).length >= 5;
  });

  const tagOnlyMethodLines = uniqueDescriptiveLines.filter((l) =>
    /^(?:tech(?:nologies)?\s*stack|tools?|skills?\s*used)\s*:/i.test(l)
  );

  let methodsPoints = 0;
  let methodsStatus = STATUS.FAILED;
  if (activeMethodLines.length >= 2) {
    methodsPoints = 6;
    methodsStatus = STATUS.PASSED;
  } else if (activeMethodLines.length === 1 || tagOnlyMethodLines.length >= 1) {
    methodsPoints = 3;
    methodsStatus = STATUS.PARTIALLY_PASSED;
  }

  const methodsCheck = createQualityCheck({
    id: "exp_methods_tools",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_methods_tools,
    earnedPoints: methodsPoints,
    status: methodsStatus,
    evidence: `${activeMethodLines.length} description line(s) integrate tools/methods into implementation details (${tagOnlyMethodLines.length} tag-only line(s)).`,
    explanation:
      "Evaluates whether technologies or engineering methodologies are embedded within described work (AI/cloud tools are not required).",
    recommendation:
      methodsStatus === STATUS.PASSED
        ? null
        : "Explain how specific tools, libraries, or methods were applied inside your project/role bullets instead of only listing tech stacks.",
  });

  // 4. exp_technical_depth (6 pts) — rewards distinct depth dimensions; ignores ungrounded hype adjectives
  const matchedDimensions = [];
  for (const [dimName, regex] of Object.entries(DEPTH_DIMENSIONS)) {
    const hasConcreteMatch = uniqueDescriptiveLines.some(
      (l) => regex.test(l) && (!HYPE_ONLY_REGEX.test(l) || CONTRIBUTION_REGEX.test(l))
    );
    if (hasConcreteMatch) {
      matchedDimensions.push(dimName);
    }
  }

  const hypeLinesCount = uniqueDescriptiveLines.filter(
    (l) => HYPE_ONLY_REGEX.test(l) && !Object.values(DEPTH_DIMENSIONS).some((r) => r.test(l))
  ).length;

  let depthPoints = 0;
  let depthStatus = STATUS.FAILED;
  if (matchedDimensions.length >= 2) {
    depthPoints = 6;
    depthStatus = STATUS.PASSED;
  } else if (matchedDimensions.length === 1) {
    depthPoints = 3;
    depthStatus = STATUS.PARTIALLY_PASSED;
  }

  const depthCheck = createQualityCheck({
    id: "exp_technical_depth",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_technical_depth,
    earnedPoints: depthPoints,
    status: depthStatus,
    evidence:
      matchedDimensions.length > 0
        ? `Evidenced ${matchedDimensions.length} technical depth dimension(s): ${matchedDimensions.join(", ")}.`
        : hypeLinesCount > 0
        ? "Found unsubstantiated complexity adjectives without concrete architectural, testing, or debugging evidence."
        : "No explicit architecture, validation, optimization, or testing details found.",
    explanation:
      "Evaluates concrete design, security/error handling, performance debugging, or testing evidence without rewarding unsupported complexity claims.",
    recommendation:
      depthStatus === STATUS.PASSED
        ? null
        : "Add concrete engineering details such as schema/API design choices, error handling, optimizations, or automated testing.",
  });

  return [scopeCheck, respCheck, methodsCheck, depthCheck];
};

module.exports = {
  assessExperienceAndProjects,
  deduplicateLines,
};
