const { extractSkills, SKILLS } = require("./skillUtils");
const { extractContactSignals } = require("../services/ats/contactExtractorService");
const { parseResumeSections } = require("../services/ats/sectionParserService");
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
 * Replaces ungrounded numeric percentages and scale quantities (not present in
 * source text and not already bracketed) with explicit placeholders.
 */
const sanitizeUnsupportedMetrics = (text, sourceNumbers, warnings = []) => {
  let out = String(text || "");

  // Protect bracketed placeholders temporarily
  const placeholders = [];
  out = out.replace(/\[[^\]]+\]/g, (match) => {
    const token = `__PH_${placeholders.length}__`;
    placeholders.push(match);
    return token;
  });

  // 1. Check ungrounded percentages (e.g. 99.8%, 45%)
  out = out.replace(/\b(\d+(?:,\d{3})*(?:\.\d+)?)%/g, (full, numStr) => {
    const cleanNum = numStr.replace(/,/g, "");
    if (sourceNumbers.has(cleanNum)) {
      return full;
    }
    warnings.push(`Replaced unsupported percentage "${full}" with placeholder.`);
    return "[verified percentage]%";
  });

  // 2. Check ungrounded scale/time/count metrics (e.g. "5,000+ records", "200ms", "3x")
  const scaleRegex =
    /\b(\d+(?:,\d{3})*(?:\.\d+)?)\+?\s*(records|users|requests|clients|customers|transactions|rows|items|ms|seconds|sec|minutes|hours|days|projects|years|x)\b/gi;

  out = out.replace(scaleRegex, (full, numStr, unit) => {
    const cleanNum = numStr.replace(/,/g, "");
    if (sourceNumbers.has(cleanNum)) {
      return full;
    }
    // Allow small rubric/recommendation counts like "1-2 pages", "3-5 bullets" (handled since "pages"/"bullets" aren't in unit list)
    warnings.push(`Replaced unsupported metric "${full}" with placeholder.`);
    const isSpaceSeparated = /\s/.test(full);
    return isSpaceSeparated
      ? `[verified number] ${unit}`
      : `[verified number]${unit}`;
  });

  // Restore bracketed placeholders
  out = out.replace(/__PH_(\d+)__/g, (_m, idx) => placeholders[Number(idx)] || "");

  return out;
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
 * plus deterministic post-generation contradiction checks.
 */
const groundResumeFeedback = (
  rawFeedback,
  sourceResumeText,
  verifiedEvidence = null
) => {
  const sourceNumbers = extractSourceNumbers(sourceResumeText);
  const sourceSkills = extractSkills(sourceResumeText);
  const sourceTechSkills = extractSkills(sourceResumeText, { category: "technical" });
  const signals = extractDeterministicEvidenceSignals(
    sourceResumeText,
    verifiedEvidence
  );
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

  // Strengths must reflect only skills/claims grounded in the resume
  const strengths = (Array.isArray(rawFeedback?.strengths) ? rawFeedback.strengths : [])
    .filter((item) => !containsInjectionCompliance(item))
    .filter((item) => {
      const fabricated = findUnsupportedSkills(item, sourceTechSkills);
      if (fabricated.length > 0) {
        warnings.push(
          `Removed strength referencing unverified skill(s): ${fabricated.join(", ")}`
        );
        return false;
      }
      return true;
    })
    .map((item) => sanitizeUnsupportedMetrics(item, sourceNumbers, warnings));

  const weaknesses = filterResumeFeedbackContradictions(
    (Array.isArray(rawFeedback?.weaknesses) ? rawFeedback.weaknesses : [])
      .filter((item) => !containsInjectionCompliance(item)),
    signals,
    warnings
  ).map((item) => sanitizeUnsupportedMetrics(item, sourceNumbers, warnings));

  const suggestions = filterResumeFeedbackContradictions(
    (Array.isArray(rawFeedback?.suggestions) ? rawFeedback.suggestions : [])
      .filter((item) => !containsInjectionCompliance(item)),
    signals,
    warnings
  ).map((item) => sanitizeUnsupportedMetrics(item, sourceNumbers, warnings));

  // Missing skills must NOT list skills already detected in the resume
  const missingSkills = (
    Array.isArray(rawFeedback?.missingSkills) ? rawFeedback.missingSkills : []
  ).filter((skillName) => {
    const keys = extractSkills(skillName);
    return !keys.some((k) => sourceSkills.includes(k));
  });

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
const groundResumeImprovement = (rawResult, { section, resumeContext = "" }) => {
  const combinedSource = `${resumeContext || ""}\n${section || ""}`;
  const sourceNumbers = extractSourceNumbers(combinedSource);
  const sourceSkills = extractSkills(combinedSource);
  const originalSkills = new Set(extractSkills(section || ""));
  const warnings = [];

  const improvedRaw = String(rawResult?.improved || "").trim();
  if (!improvedRaw) {
    throw new Error("AI returned empty improved content");
  }

  if (containsInjectionCompliance(improvedRaw)) {
    throw new Error("AI improvement failed untrusted-data safety check");
  }

  // Reject fabricated technologies not present in the user's resume/section
  const fabricatedTech = findUnsupportedSkills(improvedRaw, sourceSkills);
  if (fabricatedTech.length > 0) {
    throw new Error(
      `AI improvement introduced unsupported technologies: ${fabricatedTech.join(", ")}`
    );
  }

  // Sanitize any hallucinated numbers into clearly labeled placeholders
  const improved = sanitizeUnsupportedMetrics(
    improvedRaw,
    sourceNumbers,
    warnings
  );

  const rawChanges = (Array.isArray(rawResult?.changes) ? rawResult.changes : [])
    .filter((c) => !containsInjectionCompliance(c))
    .map((c) => sanitizeUnsupportedMetrics(c, sourceNumbers, warnings));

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

  return {
    original: String(rawResult?.original || section).trim() || section,
    improved,
    changes: [...new Set(changes)],
    groundingWarnings: warnings,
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
  sanitizeUnsupportedMetrics,
  findUnsupportedSkills,
  groundResumeFeedback,
  groundResumeImprovement,
  groundJobMatchFeedback,
};
