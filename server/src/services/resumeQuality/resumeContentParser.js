const { parseResumeSections } = require("../ats/sectionParserService");
const { evaluateDateSignals } = require("../ats/dateRecognitionService");
const { extractSkills } = require("../../utils/skillUtils");
const { CAREER_STAGE } = require("./resumeQualityConfig");

const PII_EMAIL_REGEX = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi;
const PII_URL_REGEX = /\b(?:https?:\/\/|www\.)\S+/gi;
const PII_PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{6,10}\b/g;

/**
 * Redacts email, phone, and explicit URLs before returning evidence snippets.
 */
const redactSensitiveText = (text) =>
  String(text || "")
    .replace(PII_EMAIL_REGEX, "[redacted-email]")
    .replace(PII_URL_REGEX, "[redacted-url]")
    .replace(PII_PHONE_REGEX, (m) => (m.replace(/\D/g, "").length >= 7 ? "[redacted-number]" : m))
    .replace(/\s+/g, " ")
    .trim();

const stripBulletPrefix = (line) =>
  String(line || "")
    .replace(/^[-•●▪◦*→►]\s+/, "")
    .trim();

/**
 * Splits a section's lines into bullet items and structural lines while preserving text.
 */
const parseSectionLines = (lines = []) => {
  const cleaned = lines.map((l) => String(l || "").trim()).filter(Boolean);
  const bullets = cleaned
    .filter((l) => /^[-•●▪◦*→►]\s+/.test(l))
    .map(stripBulletPrefix)
    .filter(Boolean);

  return {
    lines: cleaned,
    bullets,
    plainText: cleaned.map(stripBulletPrefix).join("\n"),
  };
};

// Signals used for structured career-stage detection (never uses graduation year or age alone)
const INTERNSHIP_OR_TRAINEE_REGEX =
  /\b(intern(?:ship)?|summer\s+analyst|trainee|apprentice|co-?op|student\s+fellow|industrial\s+training)\b/i;

const PROFESSIONAL_ROLE_REGEX =
  /\b(software\s+engineer|software\s+developer|full[- ]?stack\s+developer|backend\s+developer|frontend\s+developer|devops\s+engineer|data\s+(?:engineer|scientist|analyst)|systems?\s+engineer|sde\b|qa\s+engineer|product\s+engineer|web\s+developer|mobile\s+developer|research\s+(?:engineer|associate|scientist)|consultant|freelance\s+(?:developer|engineer|designer|consultant)|independent\s+contractor|contract\s+(?:developer|engineer))\b/i;

const FREELANCE_OR_CONTRACT_REGEX =
  /\b(freelance(?:r)?|contractor|self[- ]employed|consulting|contract\s+work|client\s+projects?)\b/i;

const EXPLICIT_FRESHER_CUE_REGEX =
  /\b(fresher|undergraduate|final[- ]year\s+(?:student|candidate)|pursuing\s+(?:b\.?tech|b\.?e|bca|b\.?sc|mca|m\.?tech|bachelor|master)|expected\s+(?:graduation|may|june|july|20\d{2})|graduating\s+(?:in\s+)?20\d{2})\b/i;

const EXPERIENCE_ACTION_LINE_REGEX =
  /\b(developed|built|implemented|designed|engineered|architected|maintained|deployed|migrated|refactored|optimized|automated|integrated|tested|delivered|researched|authored|managed|led|collaborated|resolved|reduced|improved|created)\b/i;

const VOCATIONAL_OR_ALT_EDU_REGEX =
  /\b(diploma|polytechnic|vocational|iti\b|apprenticeship|bootcamp|coding\s+bootcamp|nanodegree|associate\s+degree|nvq|certificate\s+program|professional\s+training|self[- ]taught)\b/i;

const FORMAL_DEGREE_REGEX =
  /\b(b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?\s?a\.?|b\.?\s?com|b\.?c\.?a|m\.?\s?tech|m\.?\s?e\.?|m\.?\s?sc|m\.?c\.?a|m\.?\s?s\.?|m\.?b\.?a|ph\.?\s?d|bachelor(?:'s)?|master(?:'s)?|doctorate|undergraduate|postgraduate)\b/i;

/**
 * Splits experience or project section lines into coarse entry units by looking for
 * role/title headers vs bullet lines. Never infers solo ownership or seniority from labels alone.
 */
const segmentEntries = (lines = []) => {
  if (!Array.isArray(lines) || lines.length === 0) return [];

  const entries = [];
  let current = null;

  const isLikelyEntryHeader = (line, prevWasBullet) => {
    if (/^[-•●▪◦*→►]\s+/.test(line)) return false;
    const words = line.split(/\s+/).filter(Boolean);
    const hasDelimiter = /[|—–]|\s-\s/.test(line);
    const hasYearOrPresent =
      /\b(?:19|20)\d{2}\b|\b(?:present|current|ongoing|expected)\b/i.test(line);
    const startsWithVerb =
      /^(built|developed|implemented|created|designed|worked|helped|assisted|used|optimized|reduced|increased|achieved|deployed|integrated|tested|wrote)\b/i.test(
        line
      );

    if (startsWithVerb && !hasYearOrPresent && !hasDelimiter) return false;
    if ((hasDelimiter || hasYearOrPresent) && words.length <= 18) return true;
    if (prevWasBullet && words.length <= 12 && !/[.!?]$/.test(line)) return true;
    return false;
  };

  let prevWasBullet = false;

  for (const rawLine of lines) {
    const line = String(rawLine || "").trim();
    if (!line) continue;

    const isBullet = /^[-•●▪◦*→►]\s+/.test(line);
    if (!current) {
      current = {
        title: stripBulletPrefix(line),
        lines: [line],
        bullets: isBullet ? [stripBulletPrefix(line)] : [],
      };
    } else if (isLikelyEntryHeader(line, prevWasBullet)) {
      entries.push(current);
      current = {
        title: stripBulletPrefix(line),
        lines: [line],
        bullets: [],
      };
    } else {
      current.lines.push(line);
      if (isBullet) {
        current.bullets.push(stripBulletPrefix(line));
      }
    }
    prevWasBullet = isBullet;
  }

  if (current) entries.push(current);
  return entries;
};

/**
 * Classifies career stage from concrete role/internship/academic context.
 * Does NOT classify as experienced solely because "Experience" appears,
 * nor as early_career solely from recent graduation year or age.
 */
const detectCareerStage = ({
  sectionBlocks,
  foundSections,
  dateSignals,
  fullText,
}) => {
  const expLines = sectionBlocks.experience || [];
  const projLines = sectionBlocks.projects || [];
  const eduLines = sectionBlocks.education || [];
  const summaryLines = sectionBlocks.summary || [];

  const expText = expLines.join("\n");
  const eduAndSummary = [...eduLines, ...summaryLines].join("\n");

  const expEntries = segmentEntries(expLines);
  const nonInternRoleEntries = expEntries.filter((entry) => {
    const combined = [entry.title, ...entry.lines].join(" ");
    const isIntern = INTERNSHIP_OR_TRAINEE_REGEX.test(combined);
    if (isIntern) return false;

    const hasRoleOrWorkSignal =
      PROFESSIONAL_ROLE_REGEX.test(combined) ||
      FREELANCE_OR_CONTRACT_REGEX.test(combined) ||
      EXPERIENCE_ACTION_LINE_REGEX.test(combined);
    const hasSubstantiveBody =
      entry.bullets.length >= 1 || entry.lines.length >= 2 || combined.split(/\s+/).length >= 10;

    return hasRoleOrWorkSignal && hasSubstantiveBody;
  });

  const hasInternshipInExp = expLines.some((l) => INTERNSHIP_OR_TRAINEE_REGEX.test(l));
  const hasFreelanceOrContract = expEntries.some((entry) =>
    FREELANCE_OR_CONTRACT_REGEX.test([entry.title, ...entry.lines].join(" "))
  );
  const hasExplicitStudentOrFresher =
    EXPLICIT_FRESHER_CUE_REGEX.test(eduAndSummary) ||
    /\b(fresher|entry[- ]level\s+graduate|seeking\s+(?:an?\s+)?internship|graduate\s+engineer\s+trainee)\b/i.test(
      fullText
    );
  const hasExpectedGrad = Number(dateSignals?.expectedGraduationCount || 0) > 0;
  const hasProjects = projLines.length > 0;

  // Ambiguous / conflicting: resume asserts both non-internship employment AND ongoing/expected study
  if (nonInternRoleEntries.length >= 1 && hasExpectedGrad) {
    return {
      stage: CAREER_STAGE.UNCERTAIN,
      confidence: "low",
      hasEmploymentEvidence: true,
      hasInternshipEvidence: hasInternshipInExp,
      hasFreelanceOrContract,
      nonInternRoleCount: nonInternRoleEntries.length,
      reason:
        "Career-stage signals are mixed or sparse; applying a neutral evaluation rubric without track penalties.",
      uncertaintyReason:
        "Resume contains both non-internship work descriptions and ongoing/expected study cues.",
    };
  }

  // Experienced: genuine non-internship practical roles (full-time, contract, freelance, or research)
  // AND not primarily an active student/intern-only profile
  if (nonInternRoleEntries.length >= 1) {
    return {
      stage: CAREER_STAGE.EXPERIENCED,
      confidence: nonInternRoleEntries.length >= 2 || hasFreelanceOrContract ? "high" : "medium",
      hasEmploymentEvidence: true,
      hasInternshipEvidence: hasInternshipInExp,
      hasFreelanceOrContract,
      nonInternRoleCount: nonInternRoleEntries.length,
      reason: hasFreelanceOrContract
        ? "Detected non-internship freelance/contract/professional role entries with responsibilities."
        : "Detected structured non-internship role entries with practical contributions.",
      uncertaintyReason: null,
    };
  }

  // Early-career / Fresher: explicit internship/student/fresher context OR academic education + projects without non-intern roles
  if (
    hasInternshipInExp ||
    hasExplicitStudentOrFresher ||
    (nonInternRoleEntries.length === 0 && (hasProjects || foundSections.includes("education")))
  ) {
    const clearEarlyCareer =
      hasInternshipInExp || hasExplicitStudentOrFresher || (hasProjects && foundSections.includes("education"));
    if (clearEarlyCareer) {
      return {
        stage: CAREER_STAGE.EARLY_CAREER,
        confidence: hasInternshipInExp || hasExplicitStudentOrFresher ? "high" : "medium",
        hasEmploymentEvidence: hasInternshipInExp,
        hasInternshipEvidence: hasInternshipInExp,
        hasFreelanceOrContract: false,
        nonInternRoleCount: 0,
        reason: hasInternshipInExp
          ? "Detected internship/trainee experience and early-career/project context."
          : "Detected academic and project-focused early-career profile.",
        uncertaintyReason: null,
      };
    }
  }

  // Mixed/Uncertain (e.g., expected graduation alongside a non-intern role title, or ambiguous heading/bullets)
  return {
    stage: CAREER_STAGE.UNCERTAIN,
    confidence: "low",
    hasEmploymentEvidence: nonInternRoleEntries.length > 0 || hasInternshipInExp,
    hasInternshipEvidence: hasInternshipInExp,
    hasFreelanceOrContract,
    nonInternRoleCount: nonInternRoleEntries.length,
    reason:
      "Career-stage signals are mixed or sparse; applying a neutral evaluation rubric without track penalties.",
    uncertaintyReason:
      nonInternRoleEntries.length > 0 && hasExpectedGrad
        ? "Resume contains both non-internship work descriptions and ongoing/expected study cues."
        : "Insufficient explicit role/student indicators to determine career stage reliably.",
  };
};

// Conservative whitelist of irrelevant / non-resume prose detector
const RESUME_SIGNAL_LINE_REGEX =
  /\b(summary|objective|education|experience|internship|project|skill|certification|achievement|award|publication|developer|engineer|analyst|intern|built|developed|implemented|designed|created|deployed|b\.?tech|b\.?e|bachelor|master|diploma|bootcamp|university|college|institute|github|linkedin|api|database|sql|python|java|react|node|git)\b/i;

/**
 * Evaluates whether the document contains genuinely assessable resume content
 * (ensuring padding with random unrelated prose/words cannot bypass the gate).
 */
const assessMeaningfulResumeContent = ({
  extraction,
  parsedSections,
  detectedSkills,
  dateSignals,
}) => {
  const nonHeaderLines = Object.entries(parsedSections.sectionBlocks || {})
    .filter(([key]) => key !== "header")
    .flatMap(([, lines]) => lines);

  const allLines = parsedSections.rawLines || [];
  const totalWords = String(extraction?.text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const nonHeaderWords = nonHeaderLines
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const signalLines = allLines.filter(
    (line) =>
      RESUME_SIGNAL_LINE_REGEX.test(line) ||
      extractSkills(line).length > 0
  );

  // Distinguish actual non-heading resume body signals so stuffing random unrelated prose
  // underneath empty or dummy section headings cannot bypass the meaningful-content gate.
  const headingSet = new Set(
    (parsedSections.foundSections || []).map((s) => s.toLowerCase())
  );
  const bodySignalLines = nonHeaderLines.filter(
    (line) =>
      !headingSet.has(line.toLowerCase()) &&
      (RESUME_SIGNAL_LINE_REGEX.test(line) ||
        extractSkills(line).length > 0 ||
        EXPERIENCE_ACTION_LINE_REGEX.test(line) ||
        VOCATIONAL_OR_ALT_EDU_REGEX.test(line) ||
        FORMAL_DEGREE_REGEX.test(line))
  );

  const uniqueSubstantiveSections = (parsedSections.foundSections || []).filter(
    (sec) => (parsedSections.sectionBlocks[sec] || []).length >= 1
  );

  const hasEnoughSignalDensity =
    (bodySignalLines.length >= 2 && signalLines.length >= 3) ||
    (detectedSkills.length >= 2 && bodySignalLines.length >= 1 && nonHeaderWords >= 20);

  const hasEnoughStructuredBody =
    allLines.length >= 4 &&
    totalWords >= 35 &&
    nonHeaderLines.length >= 2 &&
    (uniqueSubstantiveSections.length >= 1 || Number(dateSignals?.recognizedCount || 0) >= 1);

  const bodySignalRatio =
    nonHeaderLines.length > 0 ? bodySignalLines.length / nonHeaderLines.length : 0;

  const passed =
    Boolean(extraction?.readable) &&
    Boolean(extraction?.hasMeaningfulText) &&
    hasEnoughStructuredBody &&
    hasEnoughSignalDensity &&
    bodySignalRatio >= 0.25;

  return {
    passed,
    totalWords,
    nonHeaderWords,
    totalLines: allLines.length,
    nonHeaderLinesCount: nonHeaderLines.length,
    signalLinesCount: signalLines.length,
    bodySignalLinesCount: bodySignalLines.length,
    substantiveSectionCount: uniqueSubstantiveSections.length,
    bodySignalRatio: Math.round(bodySignalRatio * 100) / 100,
    reason: !extraction?.readable || !extraction?.hasMeaningfulText
      ? "Document could not be extracted into readable text."
      : !passed
      ? "Document lacks sufficient genuine resume structure or content density for a reliable quality assessment."
      : "Sufficient structured resume content extracted for quality assessment.",
  };
};

/**
 * Parses and structures resume content once from extracted text/metadata.
 */
const parseResumeContent = (extraction, { now = new Date() } = {}) => {
  const text = String(extraction?.text || "");
  const parsedSections = parseResumeSections(text);
  const dateSignals = evaluateDateSignals({
    resumeText: text,
    sectionBlocks: parsedSections.sectionBlocks,
    foundSections: parsedSections.foundSections,
    now,
  });
  const detectedSkills = extractSkills(text);

  const sections = {};
  for (const [key, lines] of Object.entries(parsedSections.sectionBlocks || {})) {
    sections[key] = parseSectionLines(lines);
  }

  const experienceEntries = segmentEntries(sections.experience?.lines || []);
  const projectEntries = segmentEntries(sections.projects?.lines || []);
  const researchEntries = segmentEntries(sections.research?.lines || []);
  const careerStage = detectCareerStage({
    sectionBlocks: parsedSections.sectionBlocks || {},
    foundSections: parsedSections.foundSections || [],
    dateSignals,
    fullText: text,
  });

  const meaningfulContent = assessMeaningfulResumeContent({
    extraction,
    parsedSections,
    detectedSkills,
    dateSignals,
  });

  return {
    text,
    parsedSections,
    sections,
    experienceEntries,
    projectEntries,
    researchEntries,
    dateSignals,
    detectedSkills,
    careerStage,
    meaningfulContent,
    flags: {
      hasVocationalOrAltEdu: VOCATIONAL_OR_ALT_EDU_REGEX.test(text),
      hasFormalDegree: FORMAL_DEGREE_REGEX.test(text),
    },
  };
};

const TAG_LIST_PREFIX_REGEX =
  /^(?:tech(?:nologies)?(?:\s+used)?|tech\s*stack|tools?(?:\s+used)?|environment|stack|built\s+with|skills?\s*used)\s*[:\-–—]/i;

const CONTRIBUTION_ACTION_VERB_REGEX =
  /\b(?:built|developed|implemented|engineered|architected|designed|created|integrated|deployed|configured|optimized|refactored|migrated|automated|tested|queried|containerized|secured|validated|structured|modeled|trained|evaluated|benchmarked|launched|maintained|resolved|debugged|authored|analyzed|predicted|researched|constructed|delivered|wrote)\b/i;

const STACK_LEARNING_INTENT_REGEX =
  /\b(?:interested\s+in\s+learn(?:ing)?|currently\s+learn(?:ing)?|planning\s+to\s+learn|want\s+to\s+learn|eager\s+to\s+learn|looking\s+(?:forward\s+)?to\s+learn(?:ing)?|hoping\s+to\s+learn|will\s+learn|to\s+be\s+learned)\b/i;

const STACK_GENERIC_STUB_REGEX =
  /^(?:worked\s+on|helped\s+with|assisted\s+in|did\s+coding\s+for|made\s+a?\s*project|participated\s+in|learned\s+about|responsible\s+for\s+(?:tasks|coding|work|projects?))\b/i;

const STACK_PROSE_WORDS = new Set([
  "a", "an", "the", "to", "for", "of", "in", "on", "by", "with", "using", "via",
  "from", "into", "that", "which", "while", "because", "so", "without", "instead",
  "over", "and", "or", "as", "at", "ensuring", "preventing", "reducing", "improving",
  "enabling",
]);

/**
 * Shared tech-stack line detector (supports both explicit "Tech Stack:" labels
 * and unlabeled stack lines such as "Org · React, TypeScript, Supabase, ..." or "React, Node.js, MongoDB").
 */
const isTechStackLine = (rawLine, { entryTitle = "" } = {}) => {
  const clean = stripBulletPrefix(rawLine).trim();
  if (!clean) return false;
  const titleClean = stripBulletPrefix(entryTitle || "").trim();
  if (titleClean && clean === titleClean && !TAG_LIST_PREFIX_REGEX.test(clean)) {
    return false;
  }

  if (TAG_LIST_PREFIX_REGEX.test(clean)) return true;

  // Prose lines starting with or containing an active engineering sentence verb are not stack lists
  if (CONTRIBUTION_ACTION_VERB_REGEX.test(clean)) return false;

  const segments = clean.split(/\s*[·|]\s*/).map((s) => s.trim()).filter(Boolean);
  const tail = segments.length > 1 ? segments[segments.length - 1] : clean;
  const commaParts = tail.split(/[,;|/]+/).map((p) => p.trim()).filter(Boolean);
  const words = tail.split(/\s+/).filter(Boolean);
  const proseGlue = words.filter((w) =>
    STACK_PROSE_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, ""))
  ).length;
  const skillsInTail = extractSkills(tail);
  const skillsInFull = extractSkills(clean);

  if (commaParts.length >= 2 && (skillsInTail.length >= 2 || skillsInFull.length >= 2)) {
    return true;
  }
  if (words.length >= 3 && proseGlue === 0 && skillsInFull.length >= 2) {
    return true;
  }
  return false;
};

/**
 * Shared real contribution sentence detector used consistently across Resume Quality and Job Match.
 * Excludes entry headers, tech-stack lines (labeled or unlabeled), learning intents, and vague stubs.
 */
const isRealContributionSentence = (rawLine, { entryTitle = "" } = {}) => {
  const clean = stripBulletPrefix(rawLine).trim();
  if (!clean) return false;
  const titleClean = stripBulletPrefix(entryTitle || "").trim();
  if (titleClean && clean === titleClean) return false;
  if (isTechStackLine(clean, { entryTitle })) return false;
  if (STACK_LEARNING_INTENT_REGEX.test(clean)) return false;

  // Strip optional bullet category label (e.g. "Frontend:", "Backend:", "AI Features:")
  const body = clean.replace(/^[a-z][a-z0-9\s/-]{1,22}:\s+/i, "").trim();
  if (!body || STACK_GENERIC_STUB_REGEX.test(body)) return false;
  if (/^(?:used|worked\s+with|familiar\s+with|leveraged)\s+[a-z0-9+.#,\s]+$/i.test(body)) {
    return false;
  }

  const words = body.split(/\s+/).filter(Boolean);
  if (words.length < 5) return false;
  return CONTRIBUTION_ACTION_VERB_REGEX.test(body);
};

/**
 * Returns true iff the project or role entry contains at least one real contribution sentence.
 */
const entryHasRealContributionSentence = (entry) => {
  if (!entry || !Array.isArray(entry.lines)) return false;
  const entryTitle = entry.title || "";
  return entry.lines.some((line) => isRealContributionSentence(line, { entryTitle }));
};

module.exports = {
  redactSensitiveText,
  stripBulletPrefix,
  parseSectionLines,
  segmentEntries,
  detectCareerStage,
  assessMeaningfulResumeContent,
  parseResumeContent,
  isTechStackLine,
  isRealContributionSentence,
  entryHasRealContributionSentence,
  TAG_LIST_PREFIX_REGEX,
  INTERNSHIP_OR_TRAINEE_REGEX,
  PROFESSIONAL_ROLE_REGEX,
  FREELANCE_OR_CONTRACT_REGEX,
  EXPERIENCE_ACTION_LINE_REGEX,
  VOCATIONAL_OR_ALT_EDU_REGEX,
  FORMAL_DEGREE_REGEX,
};
