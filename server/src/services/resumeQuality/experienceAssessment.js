const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  CAREER_STAGE,
  roundTwo,
  createQualityCheck,
} = require("./resumeQualityConfig");
const { extractSkills } = require("../../utils/skillUtils");
const {
  redactSensitiveText,
  stripBulletPrefix,
  segmentEntries,
  isTechStackLine,
  TAG_LIST_PREFIX_REGEX,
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
  /\b(?:implemented|engineered|architected|designed|developed|built|integrated|refactored|optimized|automated|configured|wrote|tested|debugged|resolved|migrated|deployed|containerized|secured|validated|structured|modeled|analyzed|authored|coordinated|maintained|owned|eliminated|reduced|improved|evaluated|compared|trained)\s+(?:[a-z0-9+#./-]+\s+){1,6}[a-z0-9+#.-]+/i;

const ACTION_VERB_REGEX =
  /\b(?:implemented|engineered|architected|designed|developed|built|integrated|refactored|optimized|automated|configured|wrote|tested|debugged|resolved|migrated|deployed|containerized|secured|validated|structured|modeled|analyzed|authored|coordinated|maintained|owned|eliminated|reduced|improved|evaluated|compared|trained|created|launched|delivered|streamlined|prevented)\b/i;

// Reason, trade-off, or concrete qualitative/engineering outcome (numbers NOT mandatory)
const REASON_TRADEOFF_OUTCOME_REGEX =
  /\b(?:because|so\s+that|in\s+order\s+to|to\s+(?:prevent|ensure|reduce|improve|support|handle|avoid|track|verify|automate|scale|serve|maintain|eliminate|enforce|protect|isolate)|for\s+(?:reliability|scalability|security|maintainability|tracking|role[- ]based|clean|fast|low[- ]latency|[a-z]+\s+(?:tracking|validation|workflow|workflows|auth(?:entication)?|isolation|access|models?))|enabling|allowing|ensuring|preventing|eliminating|reducing|improving|achieving|resolving|covering|resulting\s+in|instead\s+of|rather\s+than|over\s+[a-z]+\s+polling|without\s+(?:blocking|data\s+leakage|duplicat\w+|locking|manual)|trade[- ]?off|regression\s+(?:test\s+)?suites?|unit\s+tests?|integration\s+tests?|automated\s+tests?|fault[- ]toleran\w*|graceful\s+degradation|leak[- ]free|idempoten\w*|deadlock|race\s+condition|shipped|completed|delivered|benchmarked)\b/i;

const CONNECTING_PROSE_WORDS = new Set([
  "the", "a", "an", "to", "for", "of", "in", "on", "by", "with", "using", "via",
  "from", "into", "that", "which", "while", "because", "so", "without", "instead",
  "over", "and", "ensuring", "preventing", "reducing", "improving", "enabling",
]);

/**
 * Identifies keyword lists, labeled/unlabeled tech-stack lines, or comma/slash-heavy keyword soup
 * lacking real sentence grammar.
 */
const isKeywordSoupOrTagLine = (line, { entryTitle = "" } = {}) => {
  const clean = stripBulletPrefix(line).trim();
  if (!clean) return true;
  if (isTechStackLine(clean, { entryTitle })) return true;

  const words = clean.split(/\s+/).filter(Boolean);
  const commaParts = clean.split(/[,;|•·/]+/).map((p) => p.trim()).filter(Boolean);
  const hasAction = ACTION_VERB_REGEX.test(clean);
  const proseGlueCount = words.filter((w) =>
    CONNECTING_PROSE_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, ""))
  ).length;

  if (!hasAction && commaParts.length >= 2) return true;
  if (!hasAction && words.length >= 4 && proseGlueCount === 0) return true;
  if (commaParts.length >= 4 && proseGlueCount <= 1 && !hasAction) return true;
  return false;
};

/**
 * Checks whether a sentence contains an action, a method/tool, AND a reason, trade-off, or outcome.
 */
const analyzeSentenceTriad = (line, { entryTitle = "" } = {}) => {
  const clean = stripBulletPrefix(line).trim();
  const isTag = isTechStackLine(clean, { entryTitle }) || TAG_LIST_PREFIX_REGEX.test(clean);
  const isSoup = isKeywordSoupOrTagLine(clean, { entryTitle });
  const isStub = GENERIC_STUB_REGEX.test(clean);
  const words = clean.split(/\s+/).filter(Boolean);

  if (isTag || isSoup || isStub || words.length < 6) {
    return {
      isRealSentence: false,
      isTag,
      isSoup,
      hasAction: false,
      hasMethod: false,
      hasReasonOrOutcome: false,
      hasFullTriad: false,
    };
  }

  const hasAction = ACTION_VERB_REGEX.test(clean) || CONTRIBUTION_REGEX.test(clean);
  const hasMethod =
    extractSkills(clean).length > 0 ||
    METHOD_TERM_REGEX.test(clean) ||
    Object.values(DEPTH_DIMENSIONS).some((r) => r.test(clean));
  const hasReasonOrOutcome =
    REASON_TRADEOFF_OUTCOME_REGEX.test(clean) || /\d+%/.test(clean);

  return {
    isRealSentence: true,
    isTag: false,
    isSoup: false,
    hasAction,
    hasMethod,
    hasReasonOrOutcome,
    hasFullTriad: hasAction && hasMethod && hasReasonOrOutcome,
  };
};

// Concrete non-dictionary technical methods & engineering concepts
const METHOD_TERM_REGEX =
  /\b(?:rest(?:ful)?\s*api|graphql|grpc|websocket|mvc|mvvm|clean\s+architecture|microservices?|monolith|state\s+management|pagination|indexing|caching|transactions?|migrations?|normalization|role[- ]based\s+access|rbac|oauth|session\s+management|webhook|rate\s+limit(?:ing)?|cron|queue|worker|unit\s+test(?:ing|s)?|integration\s+test(?:ing|s)?|automated\s+tests?|(?:rest|api|input|schema)\s+validation|end[- ]to[- ]end|e2e|tdd|regression|ci\/cd|responsive\s+design|accessibility|ssr|seo|etl|data\s+cleaning|feature\s+engineering|cross[- ]validation|regression\s+modeling|classification|cli|socket|multithreading|concurrency|async(?:hronous)?)\b/i;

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
 * Scores a single project or role entry independently across the 4 Experience & Project criteria.
 * Requires real sentences with action + method + reason/trade-off/outcome for full marks;
 * keyword soup/tag lists earn minimal credit. Numbers are never mandatory.
 */
const scoreSingleEntry = (entry) => {
  const titleClean = stripBulletPrefix(entry?.title || "").trim();
  const bodyRaw = (entry?.lines || [])
    .map(stripBulletPrefix)
    .map((l) => l.trim())
    .filter((l) => l && l !== titleClean);

  const uniqueLines = deduplicateLines(
    bodyRaw.length > 0 ? bodyRaw : titleClean ? [titleClean] : []
  );

  const analyzed = uniqueLines.map((line) => ({
    line,
    ...analyzeSentenceTriad(line, { entryTitle: titleClean }),
    isGenericStub: GENERIC_STUB_REGEX.test(line),
  }));

  const realSentences = analyzed.filter((a) => a.isRealSentence);
  const fullTriadSentences = realSentences.filter((a) => a.hasFullTriad);
  const genericProseSentences = analyzed.filter((a) => a.isGenericStub && !a.isTag && !a.isSoup);
  const soupOrTagCount = analyzed.filter((a) => a.isTag || a.isSoup).length;

  // 1. Scope & Purpose (6) — keyword soup earns 0; generic prose sentence earns minimal 1
  const scopeSentences = realSentences.filter((a) => CONCRETE_SCOPE_REGEX.test(a.line));
  let scope = 0;
  if (scopeSentences.length >= 1 && fullTriadSentences.length >= 1) {
    scope = 6;
  } else if (scopeSentences.length >= 2 || (scopeSentences.length === 1 && realSentences.length >= 2)) {
    scope = 6;
  } else if (scopeSentences.length === 1 || realSentences.length >= 1) {
    scope = 3;
  } else if (genericProseSentences.length >= 1) {
    scope = 1;
  }

  // 2. Responsibilities & Action (7) — keyword soup earns 0; generic prose earns minimal 2
  const contribSentences = realSentences.filter((a) => a.hasAction && CONTRIBUTION_REGEX.test(a.line));
  let responsibilities = 0;
  if (fullTriadSentences.length >= 1 && contribSentences.length >= 1) {
    responsibilities = 7;
  } else if (contribSentences.length >= 2) {
    responsibilities = 5;
  } else if (contribSentences.length === 1 || realSentences.some((a) => a.hasAction)) {
    responsibilities = 3;
  } else if (genericProseSentences.length >= 1) {
    responsibilities = 2;
  }

  // 3. Methods & Tools (6) — keyword lists earn little (only 1 pt total, never competitive with sentences)
  const methodTriads = realSentences.filter((a) => a.hasFullTriad);
  const methodSentences = realSentences.filter((a) => a.hasMethod && a.hasAction);
  let methods = 0;
  if (methodTriads.length >= 1 && methodSentences.length >= 1) {
    methods = 6;
  } else if (methodSentences.length >= 2) {
    methods = 5;
  } else if (methodSentences.length === 1) {
    methods = 3;
  } else if (soupOrTagCount > 0) {
    methods = 1;
  }

  // 4. Technical Depth (6) — requires real sentences; keyword soup earns 0
  const matchedDims = new Set();
  for (const [dimName, regex] of Object.entries(DEPTH_DIMENSIONS)) {
    if (
      realSentences.some(
        (a) => regex.test(a.line) && a.hasAction && (!HYPE_ONLY_REGEX.test(a.line) || CONTRIBUTION_REGEX.test(a.line))
      )
    ) {
      matchedDims.add(dimName);
    }
  }
  let depth = 0;
  if (matchedDims.size >= 2 || (matchedDims.size >= 1 && fullTriadSentences.length >= 2)) {
    depth = 6;
  } else if (matchedDims.size === 1) {
    depth = 3;
  }

  return {
    scope,
    responsibilities,
    methods,
    depth,
    matchedDims: [...matchedDims],
    fullTriadCount: fullTriadSentences.length,
    realSentenceCount: realSentences.length,
    soupOrTagCount,
    sampleContribution: contribSentences[0]?.line || null,
  };
};

/**
 * Evaluates Experience and Project Descriptions (25 points) by scoring each
 * project/role entry separately and averaging across all evaluated entries.
 */
const assessExperienceAndProjects = (parsedResume) => {
  const {
    sections,
    experienceEntries,
    projectEntries,
    researchEntries = [],
    careerStage,
  } = parsedResume;

  const expList = Array.isArray(experienceEntries) ? experienceEntries : [];
  const projList = Array.isArray(projectEntries) ? projectEntries : [];
  const resList = Array.isArray(researchEntries) ? researchEntries : [];

  let entriesToScore = [...expList, ...projList, ...resList];
  if (entriesToScore.length === 0) {
    const fallbackLines = [
      ...(sections.experience?.lines || []),
      ...(sections.projects?.lines || []),
      ...(sections.research?.lines || []),
    ].filter(Boolean);
    if (fallbackLines.length > 0) {
      entriesToScore = segmentEntries(fallbackLines);
    }
  }

  const stageNote =
    careerStage.stage === CAREER_STAGE.EXPERIENCED
      ? "Experienced profile evaluated per role/project and averaged equally."
      : careerStage.stage === CAREER_STAGE.EARLY_CAREER
      ? "Early-career profile evaluated per project/internship and averaged fairly."
      : "Neutral per-entry evaluation averaged across available experience and project entries.";

  if (entriesToScore.length === 0) {
    const emptyReason = "No experience or project descriptions were found to evaluate.";
    const rec =
      careerStage.stage === CAREER_STAGE.EARLY_CAREER
        ? "Add at least one academic, personal, or internship project describing action, method, and reason/outcome."
        : "Add role or project entries describing scope, action, method, and reason, trade-off, or outcome.";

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
          "Write full sentences covering what you built (action), how (method), and why/result (reason or outcome).",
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
          "Explain how frameworks, languages, or methods were applied in sentences rather than listing keyword stacks.",
      }),
      createQualityCheck({
        id: "exp_technical_depth",
        category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
        maxWeight: CRITERIA_WEIGHTS.exp_technical_depth,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: emptyReason,
        explanation: "No technical challenges, trade-offs, or verification mechanisms described.",
        recommendation:
          "Highlight architectural choices, trade-offs, error handling, or testing approaches in complete sentences.",
      }),
    ];
  }

  const perEntry = entriesToScore.map(scoreSingleEntry);
  const n = perEntry.length;
  const avg = (key) => roundTwo(perEntry.reduce((sum, e) => sum + e[key], 0) / n);

  const scopePoints = avg("scope");
  const respPoints = avg("responsibilities");
  const methodsPoints = avg("methods");
  const depthPoints = avg("depth");

  const statusFor = (earned, max) => {
    if (earned >= max * 0.85) return STATUS.PASSED;
    if (earned > 0) return STATUS.PARTIALLY_PASSED;
    return STATUS.FAILED;
  };

  const fullTriadTotal = perEntry.reduce((s, e) => s + e.fullTriadCount, 0);
  const totalSoupLines = perEntry.reduce((s, e) => s + e.soupOrTagCount, 0);
  const allMatchedDims = [...new Set(perEntry.flatMap((e) => e.matchedDims))];
  const sampleLine = perEntry.find((e) => e.sampleContribution)?.sampleContribution;
  const respSample = sampleLine
    ? redactSensitiveText(sampleLine).slice(0, 100)
    : "No full contribution sentences detected.";

  const scopeCheck = createQualityCheck({
    id: "exp_purpose_scope",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_purpose_scope,
    earnedPoints: scopePoints,
    status: statusFor(scopePoints, CRITERIA_WEIGHTS.exp_purpose_scope),
    evidence: `Scored ${n} project/role entry/entries independently (avg ${scopePoints}/${CRITERIA_WEIGHTS.exp_purpose_scope}); ${fullTriadTotal} sentence(s) connect action, method, and reason/outcome.`,
    explanation: `${stageNote} Requires concrete functionality in real sentences rather than bare titles or keyword lists.`,
    recommendation:
      scopePoints >= CRITERIA_WEIGHTS.exp_purpose_scope * 0.85
        ? null
        : "Give every listed project or role a clear sentence explaining what system was built and why.",
  });

  const respCheck = createQualityCheck({
    id: "exp_responsibilities",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_responsibilities,
    earnedPoints: respPoints,
    status: statusFor(respPoints, CRITERIA_WEIGHTS.exp_responsibilities),
    evidence: `Averaged across ${n} entry/entries (${respPoints}/${CRITERIA_WEIGHTS.exp_responsibilities}): ${respSample}`,
    explanation:
      "Full credit requires real sentences combining an action, a method, and a reason, trade-off, or outcome (numbers optional).",
    recommendation:
      respPoints >= CRITERIA_WEIGHTS.exp_responsibilities * 0.85
        ? null
        : "Rewrite generic bullets or keyword lists into complete sentences stating action, method, and reason or outcome.",
  });

  const methodsCheck = createQualityCheck({
    id: "exp_methods_tools",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_methods_tools,
    earnedPoints: methodsPoints,
    status: statusFor(methodsPoints, CRITERIA_WEIGHTS.exp_methods_tools),
    evidence: `Averaged across ${n} entry/entries (${methodsPoints}/${CRITERIA_WEIGHTS.exp_methods_tools}; ${totalSoupLines} tag/keyword-list line(s) given minimal weight).`,
    explanation:
      "Technologies or methods embedded inside real action-reason/outcome sentences earn full marks; keyword lists earn little.",
    recommendation:
      methodsPoints >= CRITERIA_WEIGHTS.exp_methods_tools * 0.85
        ? null
        : "Explain in complete sentences how tools/methods were applied and what problem or trade-off they addressed.",
  });

  const depthCheck = createQualityCheck({
    id: "exp_technical_depth",
    category: CATEGORY_META.EXPERIENCE_PROJECTS.id,
    maxWeight: CRITERIA_WEIGHTS.exp_technical_depth,
    earnedPoints: depthPoints,
    status: statusFor(depthPoints, CRITERIA_WEIGHTS.exp_technical_depth),
    evidence:
      allMatchedDims.length > 0
        ? `Averaged across ${n} entry/entries (${depthPoints}/${CRITERIA_WEIGHTS.exp_technical_depth}); dimensions: ${allMatchedDims.join(", ")}.`
        : "No explicit architecture choices, trade-offs, reliability guards, or testing sentences found across entries.",
    explanation:
      "Evaluates engineering trade-offs, security/error handling, performance debugging, or testing in real sentences.",
    recommendation:
      depthPoints >= CRITERIA_WEIGHTS.exp_technical_depth * 0.85
        ? null
        : "Include architectural trade-offs, edge cases, validation, or automated testing inside each project's bullets.",
  });

  return [scopeCheck, respCheck, methodsCheck, depthCheck];
};

module.exports = {
  assessExperienceAndProjects,
  scoreSingleEntry,
  analyzeSentenceTriad,
  isKeywordSoupOrTagLine,
  deduplicateLines,
};
