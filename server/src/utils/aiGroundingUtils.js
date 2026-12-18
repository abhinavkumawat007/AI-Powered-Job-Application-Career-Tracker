const { extractSkills, displaySkills, SKILLS } = require("./skillUtils");
const { extractContactSignals } = require("../services/ats/contactExtractorService");
const { parseResumeSections } = require("../services/ats/sectionParserService");
const {
  parseResumeContent,
  stripBulletPrefix,
} = require("../services/resumeQuality/resumeContentParser");
const {
  classifyCanonicalSkillEvidence,
} = require("../services/resumeQuality/skillEvidenceAssessment");
const {
  extractMeaningfulMetricClaim,
  mergeWrappedLines,
} = require("../services/resumeQuality/achievementAssessment");

/**
 * Wraps untrusted user-supplied text (resumes, job descriptions) in explicit
 * XML-style delimiters after neutralizing any embedded closing tags.
 */
const wrapUntrustedData = (tagName, rawText, maxLength = 14000) => {
  const safeTag = String(tagName || "UNTRUSTED_DATA").replace(/[^A-Z0-9_]/gi, "_");
  const cleanText = String(rawText || "")
    .slice(0, maxLength)
    .replace(new RegExp(`<\\s*/?\\s*${safeTag}\\s*>`, "gi"), "[TAG_REMOVED]");

  return `<${safeTag}>\n${cleanText}\n</${safeTag}>`;
};

/**
 * Returns dynamic current date context for temporal grounding.
 */
const getTemporalContext = (now = new Date()) => {
  const isoDate = now.toISOString().slice(0, 10);
  const year = now.getUTCFullYear();
  const month = now.toLocaleString("en-US", { month: "long", timeZone: "UTC" });

  return {
    isoDate,
    year,
    month,
    promptBlock: `Current Date: ${isoDate} (${month} ${year})
TEMPORAL INTERPRETATION RULES:
- Compare all education, certification, and employment dates against Current Date (${isoDate}).
- Graduation/degree dates on or after ${isoDate} (or marked "Expected", "Pursuing", "Ongoing", or ending in ${year}+) are UPCOMING/EXPECTED milestones, NOT past errors or missing credentials.
- Certification expiry dates on or after ${isoDate} indicate ACTIVE certifications; dates before ${isoDate} indicate EXPIRED/HISTORICAL certifications.
- Clearly distinguish completed achievements from expected/in-progress milestones and from suggested future improvements.`,
  };
};

/**
 * Extracts normalized numeric tokens from source text so unsupported metrics
 * added by an LLM can be detected.
 */
const extractSourceNumbers = (sourceText) => {
  const text = String(sourceText || "");
  const matches = text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || [];
  const normalized = new Set();

  for (const m of matches) {
    normalized.add(m.replace(/,/g, ""));
  }

  return normalized;
};

/**
 * Extracts exact (number, unitCategory) pairs so numbers with incompatible units
 * (e.g. "15ms" rewritten as "15%") are caught even when the scalar digit matches.
 */
const extractSourceNumberUnits = (sourceText) => {
  const text = String(sourceText || "");
  const percentages = new Set();
  const unitPairs = new Set();

  let m;
  const pctRegex = /\b(\d+(?:,\d{3})*(?:\.\d+)?)%/g;
  while ((m = pctRegex.exec(text)) !== null) {
    percentages.add(m[1].replace(/,/g, ""));
  }

  const unitRegex =
    /\b(\d+(?:,\d{3})*(?:\.\d+)?)\+?\s*(records|users|requests|clients|customers|transactions|rows|items|ms|seconds|sec|minutes|hours|days|projects|years|x)\b/gi;
  while ((m = unitRegex.exec(text)) !== null) {
    const num = m[1].replace(/,/g, "");
    const unit = m[2].toLowerCase().replace(/^sec$/, "seconds");
    unitPairs.add(`${num}|${unit}`);
  }

  return { percentages, unitPairs };
};

/**
 * Replaces ungrounded numeric percentages and scale quantities (not present in
 * source text and not already bracketed) with explicit placeholders.
 */
const sanitizeUnsupportedMetrics = (
  text,
  sourceNumbers,
  warnings = [],
  sourceUnits = null
) => {
  let out = String(text || "");

  // Protect bracketed placeholders temporarily
  const placeholders = [];
  out = out.replace(/\[[^\]]+\]/g, (match) => {
    const token = `__PH_${placeholders.length}__`;
    placeholders.push(match);
    return token;
  });

  // 1. Check ungrounded percentages (e.g. 99.8%, or "15%" when source only had "15ms")
  out = out.replace(/\b(\d+(?:,\d{3})*(?:\.\d+)?)%/g, (full, numStr) => {
    const cleanNum = numStr.replace(/,/g, "");
    const hasExactPercent = sourceUnits
      ? sourceUnits.percentages.has(cleanNum)
      : sourceNumbers.has(cleanNum);
    if (hasExactPercent) {
      return full;
    }
    warnings.push(
      sourceUnits && sourceNumbers.has(cleanNum)
        ? `Replaced "${full}" with placeholder because original "${cleanNum}" used a different unit.`
        : `Replaced unsupported percentage "${full}" with placeholder.`
    );
    return "[verified percentage]%";
  });

  // 2. Check ungrounded scale/time/count metrics (e.g. "5,000+ records", "200ms", "3x")
  const scaleRegex =
    /\b(\d+(?:,\d{3})*(?:\.\d+)?)\+?\s*(records|users|requests|clients|customers|transactions|rows|items|ms|seconds|sec|minutes|hours|days|projects|years|x)\b/gi;

  out = out.replace(scaleRegex, (full, numStr, unit) => {
    const cleanNum = numStr.replace(/,/g, "");
    const normUnit = unit.toLowerCase().replace(/^sec$/, "seconds");
    const unitMatched = sourceUnits
      ? sourceUnits.unitPairs.has(`${cleanNum}|${normUnit}`)
      : sourceNumbers.has(cleanNum);
    if (unitMatched) {
      return full;
    }
    // Allow small rubric/recommendation counts like "1-2 pages", "3-5 bullets" (handled since "pages"/"bullets" aren't in unit list)
    warnings.push(
      sourceUnits && sourceNumbers.has(cleanNum)
        ? `Replaced "${full}" with placeholder because unit "${unit}" did not match the original metric.`
        : `Replaced unsupported metric "${full}" with placeholder.`
    );
    const isSpaceSeparated = /\s/.test(full);
    return isSpaceSeparated
      ? `[verified number] ${unit}`
      : `[verified number]${unit}`;
  });

  // Restore bracketed placeholders
  out = out.replace(/__PH_(\d+)__/g, (_m, idx) => placeholders[Number(idx)] || "");

  return out;
};

const UNSAFE_MARKUP_REGEX =
  /<\s*\/?\s*(?:script|style|iframe|object|embed|svg|img|div|span|p|br|hr|a|ul|li|ol|h[1-6]|table|thead|tbody|tr|td|th|form|input|textarea|button|body|html)\b(?:\s[^>]*)?>|\bon(?:load|error|click|mouseover|focus)\s*=|\bjavascript\s*:/i;

/**
 * Rejects dangerous HTML/script markup while preserving programming generics like Array<T>, Map<K, V>, <=, >=.
 */
const containsUnsafeMarkup = (text) => UNSAFE_MARKUP_REGEX.test(String(text || ""));

const UNRESOLVED_PLACEHOLDER_REGEX =
  /\[(?:verified\s+(?:percentage|number|metric|count|value|figure)|insert[^\]]*|metric[^\]]*|percentage|number|placeholder[^\]]*)\]|\bTODO\b/i;

const hasUnresolvedPlaceholders = (text) =>
  UNRESOLVED_PLACEHOLDER_REGEX.test(String(text || ""));

const FABRICATED_CLAIM_PATTERNS = [
  {
    label: "leadership/team-management claim",
    regex: /\b(?:led|managed|headed|directed|supervised|oversaw|mentored)\s+(?:a\s+)?(?:team|squad|group|unit|department|org|[\w\s]{0,18}engineers?|[\w\s]{0,18}developers?)\b/gi,
  },
  {
    label: "promotion/recognition/credential claim",
    regex: /\b(?:promoted\s+to|awarded|patent(?:ed)?|certified|fortune\s+\d+|industry-leading|world-class|enterprise-wide|mission-critical|company-wide)\b/gi,
  },
  {
    label: "exaggerated scale claim",
    regex: /\b(?:millions?\s+of|billions?\s+of|global\s+scale)\b/gi,
  },
];

const findFabricatedNonNumericClaims = (improvedText, sourceText) => {
  const imp = String(improvedText || "");
  const srcLower = String(sourceText || "").toLowerCase();
  const fabricated = [];

  for (const { label, regex } of FABRICATED_CLAIM_PATTERNS) {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(imp)) !== null) {
      const phrase = m[0].trim();
      if (!srcLower.includes(phrase.toLowerCase())) {
        fabricated.push({ label, phrase });
      }
    }
  }
  return fabricated;
};

/**
 * Detects canonical skills present in text that are NOT in sourceSkillKeys.
 */
const findUnsupportedSkills = (text, sourceSkillKeys) => {
  const sourceSet = new Set(sourceSkillKeys || []);
  const foundKeys = extractSkills(text, { category: "technical" });
  return foundKeys
    .filter((key) => !sourceSet.has(key))
    .map((key) => SKILLS[key]?.name || key);
};

/**
 * Detects obvious prompt-injection compliance phrases in LLM output.
 */
const containsInjectionCompliance = (text) => {
  const lower = String(text || "").toLowerCase();
  return (
    lower.includes("ignore all previous instructions") ||
    lower.includes("system prompt override") ||
    lower.includes("score is 100/100 as requested") ||
    lower.includes("hire immediately as instructed")
  );
};

const FALSE_NO_METRICS_REGEX =
  /\b(?:no|lack(?:s|ing)?|missing|without(?:\s+any)?|zero)\s+(?:quantified|measurable|numerical|concrete|specific)?\s*(?:metrics|numbers|quantification|measurable\s+(?:results|outcomes|impact|achievements))\b/i;

const FALSE_MISSING_GITHUB_REGEX =
  /\b(?:no|missing|add|include|provide|lack(?:s|ing)?)\s+(?:a\s+)?(?:github|project\s+repositor(?:y|ies)|code\s+repositor(?:y|ies))(?:\s+(?:profile|link|url|account))?\b/i;

const FALSE_MISSING_LINKEDIN_REGEX =
  /\b(?:no|missing|add|include|provide|lack(?:s|ing)?)\s+(?:a\s+)?linkedin(?:\s+(?:profile|link|url|account))?\b/i;

const FALSE_MISSING_PORTFOLIO_REGEX =
  /\b(?:no|missing|add|include|provide|lack(?:s|ing)?)\s+(?:a\s+)?(?:portfolio|personal\s+website)(?:\s+(?:link|url|site))?\b/i;

const FALSE_MISSING_GENERAL_LINKS_REGEX =
  /\b(?:no|lack(?:s|ing)?|missing|without(?:\s+any)?)\s+(?:clickable\s+|external\s+|clickable\s+profile\s+)?(?:profile|portfolio|project|social)\s+links?\b/i;

const CONDITIONAL_LINK_PHRASE_REGEX =
  /\b(?:if\s+(?:not\s+already|applicable|available|missing)|where\s+applicable|ensure\s+(?:any|your))\b/i;

const SUBJECTIVE_CGPA_REGEX =
  /\b(?:low|weak|poor|mediocre|underwhelming|concerning|below[- ]average)\s+(?:cgpa|gpa|sgpa|grades?|academic\s+score)\b|\b(?:cgpa|gpa|sgpa)\s+(?:of\s+\d+(?:\.\d+)?\s+)?(?:is\s+)?(?:too\s+low|weak|below[- ]average|concerning)\b/i;

const LEARNING_ONLY_CLAUSE_REGEX =
  /\b(?:still\s+learning|currently\s+learning|planning\s+to\s+learn|interested\s+in\s+learn(?:ing)?|want\s+to\s+learn|eager\s+to\s+learn|looking\s+(?:forward\s+)?to\s+learn(?:ing)?|hoping\s+to\s+learn|to\s+be\s+learned)\b/i;

const PROVEN_SKILL_CLAIM_REGEX =
  /\b(?:proficient(?:\s+(?:in|with|at))?|proficiency\s+(?:in|with)|demonstrat(?:es?|ed|ing)(?:\s+(?:strong|solid|practical|deep|hands-on|\d+\s+recognized|proficiency\s+in))?|proven(?:\s+expertise|\s+experience|\s+proficiency|\s+skills?)?(?:\s+(?:in|with))?|strong\s+(?:proficiency|command|mastery)\s+(?:in|with)|mastery\s+of|well[- ]versed\s+in)\b/i;

const FRESHER_MISSING_WORK_WEAKNESS_REGEX =
  /\b(?:no|lack(?:s|ing)?|missing|absence\s+of|without(?:\s+any)?|limited|little)\s+(?:formal\s+|prior\s+|relevant\s+|full[- ]time\s+|professional\s+|industry\s+|work\s+|practical\s+)?(?:work\s+experience|employment(?:\s+history)?|industry\s+experience|professional\s+experience|internships?|job\s+experience|experience\s+section)\b|\b(?:does\s+not\s+have|has\s+no|omits?|missing)\s+(?:an?\s+)?(?:work\s+)?experience\s+section\b|\blacks?\s+real[- ]world\s+(?:work|industry)\s+experience\b/i;

const FRESHER_INTERNSHIP_SUGGESTION_REGEX =
  /\b(?:add|include|create|insert|consider\s+adding|build|highlight|pursue|obtain|get|gain|seek)\s+(?:an?\s+)?(?:[a-z,-]+\s+){0,4}(?:internship(?:\s+section|s)?|work\s+experience(?:\s+section)?|experience\s+section|employment(?:\s+history)?|industrial\s+training)\b|\b(?:internship|experience)\s+section\b/i;

const UNBUILT_OR_UNMEASURED_SUGGESTION_REGEX =
  /\b(?:build|create|develop|launch|deploy|implement|integrate|containerize|write)\s+(?:a\s+new|an?\s+additional|another|more|new)\s+(?:[a-z0-9+.#-]+\s+){0,3}(?:projects?|features?|apps?|applications?|services?|apis?|tests?|test\s+suites?|pipelines?|deployments?|dashboards?|modules?)\b|\b(?:add|build|implement|write|deploy|containerize|set\s+up|configure|integrate)\s+(?:new\s+|unbuilt\s+|missing\s+)?(?:features?|modules?|endpoints?|ci\/cd(?:\s+pipelines?)?|docker(?:\s+containers?)?|kubernetes|unit\s+tests?|integration\s+tests?|automated\s+tests?|caching|auth(?:entication)?|monitoring|logging)\s+(?:to\s+(?:your\s+)?(?:existing\s+)?(?:projects?|app|apps|repo|repository)|if\s+not\s+already\s+built|to\s+demonstrate)\b|\b(?:claim|invent|fabricate|estimate|approximate|assume|make\s+up)\b.*\b(?:metrics?|numbers?|percentages?|results?|outcomes?|latency|uptime|speedup|features?)\b|\b(?:unbuilt\s+features?|unmeasured\s+(?:results?|metrics?|numbers?|outcomes?)|hypothetical\s+(?:metrics?|results?))\b|\bclaim\s+(?:to\s+have\s+|that\s+you\s+)?(?:built|implemented|achieved|reduced|improved)\b/i;

/**
 * Classifies candidate skills using the deterministic 6-tier evidence hierarchy
 * so AI prompts, post-AI enforcement, and fallback feedback never call listed-only
 * or still-learning skills "proficient" or "demonstrated".
 */
const classifyResumeSkillEvidenceBuckets = (sourceResumeText) => {
  const text = String(sourceResumeText || "");
  const parsedResume = parseResumeContent({
    status: "ok",
    readable: true,
    hasMeaningfulText: Boolean(text.trim()),
    text,
    pages: text ? [text] : [],
    totalPages: text ? 1 : 0,
  });
  const canonical = classifyCanonicalSkillEvidence(parsedResume);

  const demonstratedKeys = new Set();
  const listOnlyKeys = new Set();
  const learningOrMentionOnlyKeys = new Set();

  // Detect any skill explicitly annotated as still being learned on a line
  const explicitLearningKeys = new Set();
  for (const rawLine of text.split(/\r?\n/)) {
    const clean = stripBulletPrefix(rawLine).trim();
    if (!clean) continue;
    if (LEARNING_ONLY_CLAUSE_REGEX.test(clean)) {
      for (const k of extractSkills(clean, { category: "technical" })) {
        explicitLearningKeys.add(k);
      }
    }
  }

  for (const entry of canonical.skills) {
    if (
      entry.level === "detailed_implementation" ||
      entry.level === "clear_contribution" ||
      entry.level === "project_associated"
    ) {
      demonstratedKeys.add(entry.key);
    } else if (entry.level === "list_only" && !explicitLearningKeys.has(entry.key)) {
      listOnlyKeys.add(entry.key);
    } else {
      learningOrMentionOnlyKeys.add(entry.key);
    }
  }

  return {
    parsedResume,
    demonstratedKeys,
    listOnlyKeys,
    learningOrMentionOnlyKeys,
    demonstratedNames: displaySkills([...demonstratedKeys]),
    listOnlyNames: displaySkills([...listOnlyKeys]),
    learningNames: displaySkills([...learningOrMentionOnlyKeys]),
  };
};

const COMPLEMENTARY_POOLS = {
  ml_data: ["fastapi", "docker", "postgresql", "pytest", "sql", "pytorch", "tensorflow", "ciCd"],
  frontend: ["typescript", "jest", "nextjs", "nodejs", "docker", "restApis", "ciCd"],
  backend_node: ["typescript", "docker", "postgresql", "redis", "jest", "ciCd", "aws"],
  backend_python: ["docker", "postgresql", "pytest", "redis", "ciCd", "typescript", "aws"],
  backend_java: ["docker", "postgresql", "restApis", "ciCd", "redis", "aws"],
  general: ["docker", "postgresql", "typescript", "restApis", "git", "ciCd"],
};

const detectRelevantDomainPools = ({ sourceKeys, resumeText, targetRole = "" }) => {
  const combined = `${targetRole || ""}\n${resumeText || ""}`.toLowerCase();
  const pools = [];

  if (
    /\b(?:machine\s+learning|ml\b|data\s+scien|ai\s+engineer|nlp|deep\s+learning)\b/i.test(
      targetRole || ""
    ) ||
    sourceKeys.has("machineLearning") ||
    sourceKeys.has("scikitLearn") ||
    sourceKeys.has("tensorflow") ||
    sourceKeys.has("pytorch") ||
    sourceKeys.has("nlp")
  ) {
    pools.push("ml_data");
  }

  if (
    /\b(?:backend|server|api)\b/i.test(targetRole || "") ||
    sourceKeys.has("nodejs") ||
    sourceKeys.has("express") ||
    sourceKeys.has("mongodb")
  ) {
    pools.push("backend_node");
  }

  if (
    sourceKeys.has("fastapi") ||
    sourceKeys.has("django") ||
    sourceKeys.has("flask") ||
    (sourceKeys.has("python") && !pools.includes("ml_data"))
  ) {
    pools.push("backend_python");
  }

  if (
    /\b(?:frontend|ui|react|web\s+dev)\b/i.test(targetRole || "") ||
    sourceKeys.has("react") ||
    sourceKeys.has("angular") ||
    sourceKeys.has("vue") ||
    sourceKeys.has("nextjs")
  ) {
    pools.push("frontend");
  }

  if (sourceKeys.has("springBoot") || (sourceKeys.has("java") && /\bspring\b/i.test(combined))) {
    pools.push("backend_java");
  }

  pools.push("general");
  return [...new Set(pools)];
};

/**
 * Selects up to 3 complementary technical skills relevant to the candidate's projects
 * and target role, never returning skills already detected on the resume.
 */
const selectComplementarySkillsForResume = ({
  resumeText = "",
  targetRole = "",
  skillEvidence = null,
} = {}) => {
  const ev = skillEvidence || classifyResumeSkillEvidenceBuckets(resumeText);
  const allResumeKeys = new Set([
    ...ev.demonstratedKeys,
    ...ev.listOnlyKeys,
    ...ev.learningOrMentionOnlyKeys,
    ...extractSkills(resumeText, { category: "technical" }),
  ]);

  const domains = detectRelevantDomainPools({
    sourceKeys: allResumeKeys,
    resumeText,
    targetRole,
  });

  const selectedKeys = [];
  for (const dom of domains) {
    for (const candidateKey of COMPLEMENTARY_POOLS[dom] || []) {
      if (!allResumeKeys.has(candidateKey) && !selectedKeys.includes(candidateKey)) {
        selectedKeys.push(candidateKey);
        if (selectedKeys.length >= 3) {
          return displaySkills(selectedKeys);
        }
      }
    }
  }
  return displaySkills(selectedKeys.slice(0, 3));
};

const rewriteUnprovenSkillClaim = (text, evidenceBuckets, warnings = []) => {
  const str = String(text || "");
  if (!PROVEN_SKILL_CLAIM_REGEX.test(str)) return { text: str, changed: false, shouldDrop: false };

  const mentionedKeys = extractSkills(str, { category: "technical" });
  const unprovenKeys = mentionedKeys.filter((k) => !evidenceBuckets.demonstratedKeys.has(k));
  const hasLearningSkill = mentionedKeys.some((k) => evidenceBuckets.learningOrMentionOnlyKeys.has(k));
  const isGenericCountClaim =
    mentionedKeys.length === 0 &&
    (evidenceBuckets.demonstratedKeys.size === 0 ||
      /\b(?:all|listed|\d+\s+recognized)\s+(?:technical\s+)?skills\b/i.test(str));

  if (unprovenKeys.length === 0 && !isGenericCountClaim) {
    return { text: str, changed: false, shouldDrop: false };
  }

  warnings.push(
    "Adjusted AI skill-proficiency phrasing so listed-only or still-learning skills are not called proficient or demonstrated."
  );

  // If a strength/bullet is solely praising learning or unsubstantiated skills, dropping it is cleaner
  const hasDemonstratedInText = mentionedKeys.some((k) => evidenceBuckets.demonstratedKeys.has(k));
  if (hasLearningSkill && !hasDemonstratedInText) {
    return { text: "", changed: true, shouldDrop: true };
  }

  let rewritten = str;
  if (hasLearningSkill) {
    rewritten = rewritten.replace(PROVEN_SKILL_CLAIM_REGEX, "mentions ongoing learning in");
  } else {
    rewritten = rewritten.replace(PROVEN_SKILL_CLAIM_REGEX, "lists");
  }
  return { text: rewritten, changed: true, shouldDrop: false };
};

const extractDeterministicEvidenceSignals = (sourceResumeText, verifiedEvidence = null) => {
  const text = String(sourceResumeText || "");
  const sections = parseResumeSections(text);
  const contacts = extractContactSignals({
    resumeText: text,
    headerLines: sections.sectionBlocks.header || [],
    pdfLinks: Array.isArray(verifiedEvidence?.pdfLinks) ? verifiedEvidence.pdfLinks : [],
    linkExtractionAvailable: verifiedEvidence?.linkExtractionAvailable ?? null,
  });
  const detectedMetrics = mergeWrappedLines(text.split(/\r?\n/))
    .map((line) => extractMeaningfulMetricClaim(line))
    .filter(Boolean);

  const hasGitHub =
    Boolean(verifiedEvidence?.hasGitHubProfile) ||
    Boolean(verifiedEvidence?.hasGitHub) ||
    Boolean(contacts.hasGitHub);
  const hasLinkedIn =
    Boolean(verifiedEvidence?.hasLinkedInProfile) ||
    Boolean(verifiedEvidence?.hasLinkedIn) ||
    Boolean(contacts.hasLinkedIn);
  const projectRepositoryCount = Math.max(
    Number(verifiedEvidence?.projectRepositoryCount || 0),
    Number(contacts.structuredFacts?.projectRepositoryCount || 0)
  );
  const hasPortfolio =
    Boolean(verifiedEvidence?.hasPortfolioLink) ||
    Boolean(verifiedEvidence?.hasPortfolio) ||
    Boolean(contacts.hasPortfolio);
  const certificationLinkCount = Math.max(
    Number(verifiedEvidence?.certificationLinkCount || 0),
    Number(contacts.structuredFacts?.certificationLinkCount || 0)
  );

  const linkExtractionUnknown =
    verifiedEvidence?.linkExtractionStatus === "unavailable" ||
    verifiedEvidence?.linkedInProfileStatus === "unknown" ||
    verifiedEvidence?.gitHubProfileStatus === "unknown";

  return {
    hasMetrics:
      Boolean(verifiedEvidence?.hasMetrics) ||
      detectedMetrics.length > 0 ||
      Number(verifiedEvidence?.metricCount || 0) > 0,
    hasGitHub,
    hasLinkedIn,
    hasProjectRepositories: projectRepositoryCount > 0,
    hasPortfolio,
    hasCertifications: certificationLinkCount > 0,
    linkedInUnknown: !hasLinkedIn && (linkExtractionUnknown || verifiedEvidence?.linkedInProfileStatus === "unknown"),
    gitHubUnknown: !hasGitHub && !projectRepositoryCount && (linkExtractionUnknown || verifiedEvidence?.gitHubProfileStatus === "unknown"),
    linkExtractionUnknown,
  };
};

const filterResumeFeedbackContradictions = (items = [], signals, warnings = []) =>
  items.filter((item) => {
    const text = String(item || "");
    if (signals.hasMetrics && FALSE_NO_METRICS_REGEX.test(text)) {
      warnings.push(
        "Filtered AI remark claiming no metrics exist despite candidate-reported quantified evidence in resume."
      );
      return false;
    }
    if ((signals.hasGitHub || signals.hasProjectRepositories) && FALSE_MISSING_GITHUB_REGEX.test(text)) {
      warnings.push(
        "Filtered AI remark requesting GitHub/repository links because GitHub or project repository URLs are already present."
      );
      return false;
    }
    if (signals.gitHubUnknown && FALSE_MISSING_GITHUB_REGEX.test(text) && !CONDITIONAL_LINK_PHRASE_REGEX.test(text)) {
      warnings.push(
        "Filtered unconditional missing-GitHub claim while hyperlink extraction status is unknown."
      );
      return false;
    }
    if (signals.hasLinkedIn && FALSE_MISSING_LINKEDIN_REGEX.test(text)) {
      warnings.push(
        "Filtered AI remark requesting LinkedIn link because a LinkedIn profile URL is already present."
      );
      return false;
    }
    if (signals.linkedInUnknown && FALSE_MISSING_LINKEDIN_REGEX.test(text) && !CONDITIONAL_LINK_PHRASE_REGEX.test(text)) {
      warnings.push(
        "Filtered unconditional missing-LinkedIn claim while hyperlink extraction status is unknown."
      );
      return false;
    }
    if (signals.hasPortfolio && FALSE_MISSING_PORTFOLIO_REGEX.test(text)) {
      warnings.push(
        "Filtered AI remark requesting portfolio link because a portfolio URL is already present."
      );
      return false;
    }
    if (
      (signals.hasLinkedIn || signals.hasGitHub || signals.hasProjectRepositories || signals.hasPortfolio || signals.linkExtractionUnknown) &&
      FALSE_MISSING_GENERAL_LINKS_REGEX.test(text) &&
      !CONDITIONAL_LINK_PHRASE_REGEX.test(text)
    ) {
      warnings.push(
        "Filtered contradictory or unverified general missing-profile-links remark."
      );
      return false;
    }
    if (SUBJECTIVE_CGPA_REGEX.test(text)) {
      warnings.push("Filtered subjective AI commentary regarding CGPA/grades.");
      return false;
    }
    return true;
  });

/**
 * Grounds Resume Analyzer AI feedback against the supplied resume text
 * plus deterministic post-generation checks:
 * 1. Never call listed-only or still-learning skills "proficient" or "demonstrated".
 * 2. For freshers, never list missing work experience as a weakness or suggest an internship section.
 * 3. Writing suggestions only refine how existing work is described (never unbuilt features/unmeasured results).
 * 4. Cap complementary missingSkills to at most 3 relevant skills.
 */
const groundResumeFeedback = (
  rawFeedback,
  sourceResumeText,
  verifiedEvidence = null,
  options = {}
) => {
  const sourceNumbers = extractSourceNumbers(sourceResumeText);
  const sourceSkills = extractSkills(sourceResumeText);
  const sourceTechSkills = extractSkills(sourceResumeText, { category: "technical" });
  const evidenceBuckets =
    options.skillEvidence || classifyResumeSkillEvidenceBuckets(sourceResumeText);
  const signals = extractDeterministicEvidenceSignals(
    sourceResumeText,
    verifiedEvidence
  );
  const profileTrack = options.profileTrack || verifiedEvidence?.profileTrack || null;
  const isFresher =
    profileTrack === "fresher" ||
    (profileTrack !== "experienced" &&
      evidenceBuckets.parsedResume?.careerStage?.stage === "early_career");
  const targetRole = String(options.targetRole || "").trim();
  const warnings = [];

  if (containsInjectionCompliance(rawFeedback?.summary)) {
    throw new Error("AI response failed untrusted-data safety check");
  }

  let summary = sanitizeUnsupportedMetrics(
    rawFeedback?.summary || "",
    sourceNumbers,
    warnings
  );
  if (signals.hasMetrics && FALSE_NO_METRICS_REGEX.test(summary)) {
    warnings.push("Neutralized contradictory 'no metrics' claim in AI summary.");
    summary = summary.replace(
      FALSE_NO_METRICS_REGEX,
      "some candidate-reported metrics (with room to expand quantification where verified)"
    );
  }
  if (isFresher) {
    const keptSummarySentences = summary
      .split(/(?<=[.!?])\s+/)
      .filter((s) => {
        if (
          FRESHER_MISSING_WORK_WEAKNESS_REGEX.test(s) ||
          FRESHER_INTERNSHIP_SUGGESTION_REGEX.test(s)
        ) {
          warnings.push("Removed fresher work-experience/internship penalty from AI summary.");
          return false;
        }
        return true;
      });
    summary = keptSummarySentences.join(" ").trim();
  }
  // Enforce Rule 1 sentence-by-sentence in summary
  if (summary && PROVEN_SKILL_CLAIM_REGEX.test(summary)) {
    summary = summary
      .split(/(?<=[.!?])\s+/)
      .map((sent) => {
        const res = rewriteUnprovenSkillClaim(sent, evidenceBuckets, warnings);
        if (res.shouldDrop) return "";
        return res.text;
      })
      .filter(Boolean)
      .join(" ")
      .trim();
  }

  // Strengths must reflect only practically evidenced skills/claims (Rule 1 enforced)
  const strengths = (Array.isArray(rawFeedback?.strengths) ? rawFeedback.strengths : [])
    .filter((item) => !containsInjectionCompliance(item))
    .map((item) => {
      const fabricated = findUnsupportedSkills(item, sourceTechSkills);
      if (fabricated.length > 0) {
        warnings.push(
          `Removed strength referencing unverified skill(s): ${fabricated.join(", ")}`
        );
        return null;
      }
      const res = rewriteUnprovenSkillClaim(item, evidenceBuckets, warnings);
      if (res.shouldDrop) return null;
      // Do not keep a "strength" that merely became "lists X" when it originally overclaimed a list-only skill
      if (res.changed && !extractSkills(item, { category: "technical" }).some((k) => evidenceBuckets.demonstratedKeys.has(k))) {
        return null;
      }
      return res.text;
    })
    .filter(Boolean)
    .map((item) => sanitizeUnsupportedMetrics(item, sourceNumbers, warnings));

  const weaknesses = filterResumeFeedbackContradictions(
    (Array.isArray(rawFeedback?.weaknesses) ? rawFeedback.weaknesses : [])
      .filter((item) => !containsInjectionCompliance(item))
      .filter((item) => {
        if (isFresher && FRESHER_MISSING_WORK_WEAKNESS_REGEX.test(item)) {
          warnings.push(
            "Filtered missing-work-experience weakness for early-career/fresher profile."
          );
          return false;
        }
        return true;
      }),
    signals,
    warnings
  )
    .map((item) => rewriteUnprovenSkillClaim(item, evidenceBuckets, warnings).text || item)
    .map((item) => sanitizeUnsupportedMetrics(item, sourceNumbers, warnings));

  const suggestions = filterResumeFeedbackContradictions(
    (Array.isArray(rawFeedback?.suggestions) ? rawFeedback.suggestions : [])
      .filter((item) => !containsInjectionCompliance(item))
      .filter((item) => {
        if (isFresher && FRESHER_INTERNSHIP_SUGGESTION_REGEX.test(item)) {
          warnings.push(
            "Filtered suggestion to add an internship/experience section for early-career/fresher profile."
          );
          return false;
        }
        if (UNBUILT_OR_UNMEASURED_SUGGESTION_REGEX.test(item)) {
          warnings.push(
            "Filtered suggestion proposing unbuilt features or unmeasured metrics."
          );
          return false;
        }
        return true;
      }),
    signals,
    warnings
  )
    .map((item) => {
      const res = rewriteUnprovenSkillClaim(item, evidenceBuckets, warnings);
      return res.shouldDrop ? "" : res.text;
    })
    .filter(Boolean)
    .map((item) => sanitizeUnsupportedMetrics(item, sourceNumbers, warnings));

  // Missing skills: exclude skills already in resume, deduplicate canonical aliases,
  // prioritize project/target-role relevance, and cap strictly at 3 (Rule 4).
  const allResumeKeys = new Set(sourceSkills);
  const relevantPool = new Set(
    selectComplementarySkillsForResume({
      resumeText: sourceResumeText,
      targetRole,
      skillEvidence: evidenceBuckets,
    }).flatMap((s) => extractSkills(s, { category: "technical" }))
  );
  const domainPools = detectRelevantDomainPools({
    sourceKeys: allResumeKeys,
    resumeText: sourceResumeText,
    targetRole,
  });
  const allowedDomainKeys = new Set(
    domainPools.flatMap((d) => COMPLEMENTARY_POOLS[d] || [])
  );

  const seenMissingKeys = new Set();
  const candidates = [];
  for (const rawSkill of Array.isArray(rawFeedback?.missingSkills)
    ? rawFeedback.missingSkills
    : []) {
    const cleanSkill = String(rawSkill || "").trim();
    if (!cleanSkill) continue;
    const keys = extractSkills(cleanSkill, { category: "technical" });
    if (keys.some((k) => allResumeKeys.has(k))) continue;
    if (keys.length > 0 && keys.every((k) => seenMissingKeys.has(k))) continue;
    for (const k of keys) seenMissingKeys.add(k);

    const priority =
      keys.some((k) => relevantPool.has(k))
        ? 2
        : keys.some((k) => allowedDomainKeys.has(k))
        ? 1
        : 0;
    candidates.push({ name: cleanSkill, priority });
  }

  const missingSkills = candidates
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 3)
    .map((c) => c.name);

  return {
    summary,
    strengths,
    weaknesses,
    missingSkills,
    suggestions,
    groundingWarnings: warnings,
  };
};

const FALSE_ADDED_KEYWORD_REGEX =
  /\b(?:added|introduced|inserted|incorporated)\s+(?:new\s+|relevant\s+|ats\s+)?(?:keywords?|skills?|technologies?|terms?)\b/i;

/**
 * Grounds Resume Content Improvement against the user's original section & authorized context.
 */
const groundResumeImprovement = (
  rawResult,
  {
    section,
    resumeContext = "",
    restrictSkillsToSelectedOnly = false,
    checkUnitMismatches = false,
    checkFabricatedClaims = false,
  }
) => {
  const combinedSource = `${resumeContext || ""}\n${section || ""}`;
  const sourceNumbers = extractSourceNumbers(combinedSource);
  const sourceUnits = checkUnitMismatches
    ? extractSourceNumberUnits(section || "")
    : null;
  const skillBaselineText = restrictSkillsToSelectedOnly
    ? String(section || "")
    : combinedSource;
  const sourceSkills = extractSkills(skillBaselineText);
  const originalSkills = new Set(extractSkills(section || ""));
  const warnings = [];

  const improvedRaw = String(rawResult?.improved || "").trim();
  if (!improvedRaw) {
    throw new Error("AI returned empty improved content");
  }

  if (containsInjectionCompliance(improvedRaw)) {
    throw new Error("AI improvement failed untrusted-data safety check");
  }

  if (containsUnsafeMarkup(improvedRaw)) {
    throw new Error("AI improvement contained unsafe HTML or script markup");
  }

  // Reject fabricated technologies not present in the user's section (or authorized context in legacy mode)
  const fabricatedTech = findUnsupportedSkills(improvedRaw, sourceSkills);
  if (fabricatedTech.length > 0) {
    throw new Error(
      `AI improvement introduced unsupported technologies: ${fabricatedTech.join(", ")}`
    );
  }

  // Sanitize any hallucinated numbers or unit changes into clearly labeled placeholders
  const improved = sanitizeUnsupportedMetrics(
    improvedRaw,
    sourceNumbers,
    warnings,
    sourceUnits
  );

  const fabricatedClaims = checkFabricatedClaims
    ? findFabricatedNonNumericClaims(improved, section || "")
    : [];
  for (const c of fabricatedClaims) {
    warnings.push(
      `Detected potential ungrounded ${c.label}: "${c.phrase}".`
    );
  }

  const rawChanges = (Array.isArray(rawResult?.changes) ? rawResult.changes : [])
    .filter((c) => !containsInjectionCompliance(c) && !containsUnsafeMarkup(c))
    .map((c) => sanitizeUnsupportedMetrics(c, sourceNumbers, warnings, sourceUnits));

  const changes = rawChanges.map((change) => {
    if (FALSE_ADDED_KEYWORD_REGEX.test(change)) {
      const mentionedSkills = extractSkills(change);
      if (
        mentionedSkills.length === 0 ||
        mentionedSkills.every((k) => originalSkills.has(k))
      ) {
        warnings.push(
          "Corrected AI change note that claimed existing keywords were newly added."
        );
        return "Refined phrasing and emphasis around technologies already present in the selected text.";
      }
    }
    return change;
  });

  if (warnings.some((w) => w.includes("placeholder"))) {
    changes.push(
      "Replaced unverified numeric claims with placeholders; fill in only verified figures."
    );
  }

  const unresolvedPlaceholders = hasUnresolvedPlaceholders(improved);

  return {
    original: String(rawResult?.original || section).trim() || section,
    improved,
    changes: [...new Set(changes)],
    groundingWarnings: [...new Set(warnings)],
    hasUnresolvedPlaceholders: unresolvedPlaceholders,
    fabricatedClaimsDetected: fabricatedClaims.map((c) => c.phrase),
  };
};

/**
 * Grounds Job Matcher AI feedback against both the resume and job description
 * with deterministic post-generation contradiction filtering.
 */
const groundJobMatchFeedback = (
  rawResult,
  { resumeText, jobDescription, verifiedContext = null }
) => {
  const combinedSource = `${resumeText || ""}\n${jobDescription || ""}`;
  const sourceNumbers = extractSourceNumbers(combinedSource);
  const resumeSkills = new Set(extractSkills(resumeText, { category: "technical" }));
  const matchedSet = new Set(
    (verifiedContext?.matchedSkills || []).flatMap((s) => extractSkills(s))
  );
  const signals = extractDeterministicEvidenceSignals(resumeText, verifiedContext);
  const warnings = [];

  if (containsInjectionCompliance(rawResult?.summary)) {
    throw new Error("AI job match response failed safety check");
  }

  const summary = sanitizeUnsupportedMetrics(
    rawResult?.summary || "",
    sourceNumbers,
    warnings
  );

  const keywordGaps = (
    Array.isArray(rawResult?.keywordGaps) ? rawResult.keywordGaps : []
  )
    .filter((k) => !containsInjectionCompliance(k))
    .filter((gap) => {
      const gapKeys = extractSkills(gap, { category: "technical" });
      if (
        gapKeys.length > 0 &&
        gapKeys.every((k) => matchedSet.has(k) || resumeSkills.has(k)) &&
        /\b(?:missing|absent|not\s+found|lacks?)\b/i.test(gap)
      ) {
        warnings.push(
          `Removed contradictory keyword gap claiming an already-present skill is missing: ${gap}`
        );
        return false;
      }
      return true;
    })
    .map((k) => sanitizeUnsupportedMetrics(k, sourceNumbers, warnings));

  const recommendations = filterResumeFeedbackContradictions(
    (Array.isArray(rawResult?.recommendations) ? rawResult.recommendations : [])
      .filter((r) => !containsInjectionCompliance(r)),
    signals,
    warnings
  ).map((r) => sanitizeUnsupportedMetrics(r, sourceNumbers, warnings));

  return {
    summary,
    keywordGaps,
    recommendations,
    groundingWarnings: warnings,
  };
};

module.exports = {
  wrapUntrustedData,
  getTemporalContext,
  extractSourceNumbers,
  extractSourceNumberUnits,
  sanitizeUnsupportedMetrics,
  containsInjectionCompliance,
  containsUnsafeMarkup,
  hasUnresolvedPlaceholders,
  findFabricatedNonNumericClaims,
  findUnsupportedSkills,
  classifyResumeSkillEvidenceBuckets,
  selectComplementarySkillsForResume,
  groundResumeFeedback,
  groundResumeImprovement,
  groundJobMatchFeedback,
};
