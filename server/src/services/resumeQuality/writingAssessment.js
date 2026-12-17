const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  createQualityCheck,
} = require("./resumeQualityConfig");
const { stripBulletPrefix, redactSensitiveText } = require("./resumeContentParser");
const { SKILLS, extractSkills } = require("../../utils/skillUtils");

const GENERIC_FILLER_REGEX =
  /\b(?:hardworking|team\s+player|fast\s+learner|quick\s+learner|self[- ]starter|detail[- ]oriented|results[- ]driven|passionate\s+(?:about\s+technology|individual|developer)|go[- ]getter|think\s+outside\s+the\s+box|synergy|dynamic\s+individual|responsible\s+for\s+(?:various|all|multiple)\s+(?:tasks|duties)|good\s+communication\s+skills)\b/i;

const INFORMATIVE_TECHNICAL_REGEX =
  /\b(?:built|developed|implemented|designed|engineered|architected|integrated|configured|deployed|automated|tested|resolved|reduced|improved|optimized|migrated|queried|authored|researched|analyzed|created|managed)\b/i;

const lineSignature = (line) =>
  String(line || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .join(" ");

/**
 * Evaluates Clarity and Professional Writing (15 points).
 * Treats concise bullet fragments as valid resume writing, marks nuanced
 * grammar/semantics Unverified, and flags long paragraphs as warnings only.
 */
const assessWritingClarity = (parsedResume) => {
  const { sections } = parsedResume;
  const bodyLines = [
    ...(sections.summary?.lines || []),
    ...(sections.experience?.lines || []),
    ...(sections.projects?.lines || []),
    ...(sections.achievements?.lines || []),
  ]
    .map(stripBulletPrefix)
    .filter(Boolean);

  const informationalWarnings = [];

  // Treat >90-word unbroken paragraph blocks as an informational readability risk, never auto-fail
  const longParagraphs = bodyLines.filter(
    (l) => l.split(/\s+/).filter(Boolean).length > 90
  );
  if (longParagraphs.length > 0) {
    informationalWarnings.push(
      `Detected ${longParagraphs.length} paragraph block(s) exceeding 90 words; breaking dense prose into concise bullets can improve scannability.`
    );
  }

  // 1. wrt_substance_clarity (6 pts) — accepts concise technical bullets; rejects generic filler
  let substancePoints = 0;
  let substanceStatus = STATUS.FAILED;

  if (bodyLines.length === 0) {
    substancePoints = 0;
    substanceStatus = STATUS.FAILED;
  } else {
    const fillerLines = bodyLines.filter((l) => GENERIC_FILLER_REGEX.test(l));
    const informativeLines = bodyLines.filter((l) => {
      const words = l.split(/\s+/).filter(Boolean);
      return (
        !GENERIC_FILLER_REGEX.test(l) &&
        (INFORMATIVE_TECHNICAL_REGEX.test(l) ||
          extractSkills(l).length > 0 ||
          words.length >= 6)
      );
    });

    const fillerRatio = fillerLines.length / bodyLines.length;
    const informativeRatio = informativeLines.length / bodyLines.length;

    if (fillerRatio <= 0.15 && informativeRatio >= 0.5) {
      substancePoints = 6;
      substanceStatus = STATUS.PASSED;
    } else if (fillerRatio <= 0.4 && informativeRatio >= 0.25) {
      substancePoints = 3;
      substanceStatus = STATUS.PARTIALLY_PASSED;
    }
  }

  const substanceCheck = createQualityCheck({
    id: "wrt_substance_clarity",
    category: CATEGORY_META.WRITING_CLARITY.id,
    maxWeight: CRITERIA_WEIGHTS.wrt_substance_clarity,
    earnedPoints: substancePoints,
    status: substanceStatus,
    evidence: `${bodyLines.length} descriptive line(s) checked for generic buzzword filler vs. concrete technical substance (concise bullet fragments accepted).`,
    explanation:
      "Evaluates concrete descriptive clarity over vague filler without penalizing concise bullet fragments or non-sentence technical phrasing.",
    recommendation:
      substanceStatus === STATUS.PASSED
        ? null
        : "Replace generic personality filler (e.g. 'hardworking team player') with specific actions and technical details.",
  });

  // 2. wrt_uniqueness_conciseness (5 pts) — contextual keyword stuffing & duplicated lines only
  const descriptiveLinesForDup = [
    ...(sections.experience?.bullets || []),
    ...(sections.projects?.bullets || []),
    ...(sections.achievements?.bullets || []),
    ...(sections.summary?.lines || []),
  ]
    .map(stripBulletPrefix)
    .filter((l) => l.split(/\s+/).length >= 4);

  const seenSignatures = new Set();
  let duplicateLinesCount = 0;
  for (const line of descriptiveLinesForDup) {
    const sig = lineSignature(line);
    if (!sig) continue;
    if (seenSignatures.has(sig)) {
      duplicateLinesCount += 1;
    } else {
      seenSignatures.add(sig);
    }
  }

  // Contextual keyword stuffing:
  // - Exempt legitimate Skills sections and explicit project/role Tech stack / Tools tag lines.
  // - Require genuine manipulative repetition (repeating exact token >=3 times within short low-diversity line)
  //   OR unlinked dense comma-less keyword dumps lacking descriptive prose.
  const LEGIT_TECH_TAG_REGEX =
    /^(?:tech(?:nologies)?(?:\s+used)?|tech\s*stack|tools?(?:\s+used)?|environment|stack|skills?\s*used|built\s+with)\s*:/i;

  let stuffingLinesCount = 0;
  const stuffingExcerpts = [];
  const allSkillNamesLower = Object.values(SKILLS).map((s) => s.name.toLowerCase());
  for (const line of bodyLines) {
    if (LEGIT_TECH_TAG_REGEX.test(line)) {
      continue;
    }

    const tokens = line
      .toLowerCase()
      .replace(/[,;|•/()]+/g, " ")
      .split(/\s+/)
      .filter(Boolean);

    const freq = new Map();
    for (const tok of tokens) {
      if (tok.length < 2) continue;
      freq.set(tok, (freq.get(tok) || 0) + 1);
    }

    const uniqueRatio = tokens.length > 0 ? new Set(tokens).size / tokens.length : 1;
    const hasRepeatedBurst =
      [...freq.entries()].some(
        ([tok, count]) =>
          count >= 3 &&
          (allSkillNamesLower.includes(tok) ||
            /^(?:react|node|python|java|javascript|mongodb|sql|aws|docker|api)$/i.test(tok))
      ) && uniqueRatio < 0.72;

    const detectedInLine = extractSkills(line);
    const hasCommaListStructure = (line.match(/,/g) || []).length >= 2;
    const isDenseTagSpam =
      detectedInLine.length >= 6 &&
      !INFORMATIVE_TECHNICAL_REGEX.test(line) &&
      (!hasCommaListStructure || uniqueRatio < 0.65);

    if (hasRepeatedBurst || isDenseTagSpam) {
      stuffingLinesCount += 1;
      stuffingExcerpts.push(redactSensitiveText(line).slice(0, 80));
    }
  }

  const dupRatio =
    descriptiveLinesForDup.length > 0
      ? duplicateLinesCount / descriptiveLinesForDup.length
      : 0;

  let uniqPoints = 0;
  let uniqStatus = STATUS.FAILED;
  if (descriptiveLinesForDup.length === 0 && bodyLines.length === 0) {
    uniqPoints = 0;
    uniqStatus = STATUS.FAILED;
  } else if (dupRatio <= 0.12 && stuffingLinesCount === 0) {
    uniqPoints = 5;
    uniqStatus = STATUS.PASSED;
  } else if (dupRatio <= 0.35 && stuffingLinesCount <= 1) {
    uniqPoints = 3;
    uniqStatus = STATUS.PARTIALLY_PASSED;
  }

  const excerptDetail =
    stuffingExcerpts.length > 0
      ? ` Triggered by: "${stuffingExcerpts[0]}"${stuffingExcerpts.length > 1 ? ` (+${stuffingExcerpts.length - 1} more)` : ""}.`
      : "";

  const uniqCheck = createQualityCheck({
    id: "wrt_uniqueness_conciseness",
    category: CATEGORY_META.WRITING_CLARITY.id,
    maxWeight: CRITERIA_WEIGHTS.wrt_uniqueness_conciseness,
    earnedPoints: uniqPoints,
    status: uniqStatus,
    evidence: `${duplicateLinesCount} duplicated bullet(s) (${Math.round(dupRatio * 100)}%) and ${stuffingLinesCount} manipulative keyword-stuffing line(s).${excerptDetail}`,
    explanation:
      "Detects duplicated statements and manipulative keyword repetition while exempting Skills sections, legitimate Tech stack lines, and natural cross-project tool mentions.",
    recommendation:
      uniqStatus === STATUS.PASSED
        ? null
        : "Remove copy-pasted bullets and manipulative repeated keywords; keep technologies cleanly in project stack tags or descriptive action bullets.",
  });

  // 3. wrt_grammar_nuance (4 pts) — intentionally Unverified
  const grammarCheck = createQualityCheck({
    id: "wrt_grammar_nuance",
    category: CATEGORY_META.WRITING_CLARITY.id,
    maxWeight: CRITERIA_WEIGHTS.wrt_grammar_nuance,
    earnedPoints: 0,
    status: STATUS.UNVERIFIED,
    evidence:
      "Deterministic checks do not evaluate full grammar, tone, or semantic writing fluency.",
    explanation:
      "Marked Unverified (zero automatic credit) because regex heuristics cannot reliably assess grammatical correctness or editorial quality.",
    recommendation: null,
  });

  return {
    checks: [substanceCheck, uniqCheck, grammarCheck],
    informationalWarnings,
  };
};

module.exports = {
  assessWritingClarity,
};
