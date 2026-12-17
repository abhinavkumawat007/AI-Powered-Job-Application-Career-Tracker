const { analyzeLineDates } = require("./dateRecognitionService");
const { SECTION_HEADING_PATTERNS } = require("./sectionParserService");

const DEGREE_HINT_REGEX =
  /\b(?:b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?\s?c\.?a|b\.?\s?a\.?|b\.?\s?com|m\.?\s?tech|m\.?\s?e\.?|m\.?\s?sc|m\.?\s?c\.?a|m\.?\s?s\.?|m\.?\s?b\.?a|ph\.?\s?d|bachelor(?:'s)?|master(?:'s)?|doctorate|diploma|class\s+(?:x|xii|10|12)|secondary)\b/i;

const INSTITUTION_HINT_REGEX =
  /\b(?:university|college|institute|school|academy|polytechnic|iit|nit|iiit|ist\b|mit\b|stanford|harvard)\b/i;

const ORG_OR_ROLE_HINT_REGEX =
  /\b(?:engineer|developer|intern|analyst|scientist|architect|consultant|manager|lead|associate|inc\.?|ltd\.?|llc|corp\.?|technologies|systems|solutions|labs|studio|company)\b/i;

const DATED_SECTIONS = ["education", "experience", "projects", "certifications"];

const stripBullet = (s) =>
  String(s || "")
    .replace(/^[-•●▪◦*→►]\s+/, "")
    .trim();

const looksLikeSectionHeadingLine = (text) => {
  const clean = String(text || "").replace(/[:\-–—|]+$/, "").trim();
  if (!clean || clean.length > 50 || /[.!?]$/.test(clean)) return null;
  for (const [secKey, pat] of Object.entries(SECTION_HEADING_PATTERNS)) {
    if (pat.test(clean)) return secKey;
  }
  return null;
};

/**
 * Groups ordered lines (from coordinate layout or plain text) into section-scoped
 * candidate entries, supporting multiline titles, right-aligned dates, and adjacent-line dates
 * without blindly matching across neighboring entries.
 */
const segmentSectionEntries = (lines = [], sectionKey) => {
  const entries = [];
  let current = null;

  const isHeaderCandidate = (lineObj, prevWasBullet) => {
    const raw = stripBullet(lineObj.text || "");
    if (!raw) return false;
    const isBullet = /^[-•●▪◦*→►]\s+/.test(lineObj.text || "");
    if (isBullet) return false;

    const words = raw.split(/\s+/).filter(Boolean);
    const hasRightDate = Boolean(lineObj.rightAlignedText && analyzeLineDates(lineObj.rightAlignedText).recognized.length > 0);
    const lineDates = analyzeLineDates(raw);
    const hasLineDate = lineDates.recognized.length > 0;
    const startsActionVerb =
      /^(?:built|developed|implemented|created|designed|worked|helped|assisted|used|optimized|reduced|increased|achieved|deployed|integrated|tested|wrote|led|managed|evaluated|trained)\b/i.test(
        raw
      );

    if (startsActionVerb && !hasRightDate && !hasLineDate) return false;

    if (sectionKey === "education") {
      if (INSTITUTION_HINT_REGEX.test(raw) || DEGREE_HINT_REGEX.test(raw)) {
        // Multiline degree + institution: if current entry already has a degree AND current line introduces a new institution/school, start new entry
        if (!current) return true;
        const currJoined = current.lines.map((l) => l.text).join(" ");
        const currHasInst = INSTITUTION_HINT_REGEX.test(currJoined);
        const currHasDeg = DEGREE_HINT_REGEX.test(currJoined);
        if (INSTITUTION_HINT_REGEX.test(raw) && currHasInst) return true;
        if (DEGREE_HINT_REGEX.test(raw) && currHasDeg && !INSTITUTION_HINT_REGEX.test(currJoined)) {
          return true;
        }
        if (prevWasBullet) return true;
        return false;
      }
      if ((hasRightDate || hasLineDate) && current) {
        const currJoined = current.lines.map((l) => l.text).join(" ");
        const currDateCount = analyzeLineDates(currJoined).recognized.length;
        // If current entry already has dates and this line looks like a new short header, start a new entry
        if (currDateCount > 0 && words.length <= 14 && !/^(?:cgpa|gpa|percentage|grade|coursework)/i.test(raw)) {
          return true;
        }
      }
      return false;
    }

    if (hasRightDate) return true;
    if ((/[|—–]|\s-\s/.test(raw) || hasLineDate) && words.length <= 18) return true;
    if (sectionKey === "experience" && ORG_OR_ROLE_HINT_REGEX.test(raw) && words.length <= 14 && prevWasBullet) {
      return true;
    }
    if (prevWasBullet && words.length <= 12 && !/[.!?]$/.test(raw)) return true;
    return false;
  };

  let prevWasBullet = false;
  for (const lineObj of lines) {
    const rawText = String(lineObj.text || "").trim();
    if (!rawText) continue;
    const isBullet = /^[-•●▪◦*→►]\s+/.test(rawText);

    if (!current || isHeaderCandidate(lineObj, prevWasBullet)) {
      if (current) entries.push(current);
      current = { lines: [lineObj] };
    } else {
      current.lines.push(lineObj);
    }
    prevWasBullet = isBullet;
  }
  if (current) entries.push(current);

  return entries;
};

/**
 * Performs coordinate-backed structured field & date association within section and entry boundaries.
 * Never returns personal text/PII in its public summary; reports counts & association status only.
 */
const assessStructuredFieldAssociation = ({
  coordinateLines = null,
  sectionParse,
  dateSignals,
  now = new Date(),
}) => {
  const hasCoordLines = Array.isArray(coordinateLines) && coordinateLines.length > 0;
  const sectionLineObjs = {};

  if (hasCoordLines) {
    let curSec = "header";
    for (const line of coordinateLines) {
      if (line.isRunningHeaderFooter) continue;
      const headingKey = looksLikeSectionHeadingLine(line.text);
      if (headingKey) {
        curSec = headingKey;
        if (!sectionLineObjs[curSec]) sectionLineObjs[curSec] = [];
        continue;
      }
      if (!sectionLineObjs[curSec]) sectionLineObjs[curSec] = [];
      sectionLineObjs[curSec].push(line);
    }
  } else {
    for (const [secKey, lines] of Object.entries(sectionParse?.sectionBlocks || {})) {
      sectionLineObjs[secKey] = (lines || []).map((t) => ({
        text: t,
        rightAlignedText: null,
        hasRightAlignedPair: false,
      }));
    }
  }

  const presentDatedSections = DATED_SECTIONS.filter((sec) =>
    (sectionParse?.foundSections || []).includes(sec) ||
    (Array.isArray(sectionLineObjs[sec]) && sectionLineObjs[sec].length > 0)
  );

  let totalEntriesEvaluated = 0;
  let entriesWithDates = 0;
  let rightAlignedDateEntries = 0;
  let multilineEntries = 0;
  let expectedGraduationEntries = 0;
  let eduWithDegreeAndInst = 0;
  let eduTotalEntries = 0;
  let expWithRoleOrOrg = 0;
  let expTotalEntries = 0;
  let projTotalEntries = 0;
  let crossEntryAmbiguities = 0;

  const sectionSummaries = {};

  for (const sec of presentDatedSections) {
    const secObjs = sectionLineObjs[sec] || [];
    const entries = segmentSectionEntries(secObjs, sec);
    let secDatedEntries = 0;

    for (const entry of entries) {
      totalEntriesEvaluated += 1;
      const joined = entry.lines.map((l) => l.text).join("\n");
      const entryDateRes = analyzeLineDates(joined, now);
      const hasRightDate = entry.lines.some(
        (l) => l.rightAlignedText && analyzeLineDates(l.rightAlignedText, now).recognized.length > 0
      );
      const hasDate = entryDateRes.recognized.length > 0 || hasRightDate;

      if (hasDate) {
        entriesWithDates += 1;
        secDatedEntries += 1;
      }
      if (hasRightDate) {
        rightAlignedDateEntries += 1;
      }

      // Multiline header/title check (first 2 non-bullet lines contribute to entry identity/institution/degree)
      const nonBulletLines = entry.lines.filter((l) => !/^[-•●▪◦*→►]\s+/.test(l.text));
      if (nonBulletLines.length >= 2) {
        multilineEntries += 1;
      }

      if (sec === "education") {
        eduTotalEntries += 1;
        if (DEGREE_HINT_REGEX.test(joined) && INSTITUTION_HINT_REGEX.test(joined)) {
          eduWithDegreeAndInst += 1;
        }
        if (entryDateRes.hasFutureDate || entryDateRes.presentCount > 0) {
          expectedGraduationEntries += 1;
        }
      } else if (sec === "experience") {
        expTotalEntries += 1;
        if (ORG_OR_ROLE_HINT_REGEX.test(joined) || nonBulletLines.length >= 1) {
          expWithRoleOrOrg += 1;
        }
      } else if (sec === "projects") {
        projTotalEntries += 1;
      }

      // Flag ambiguous cross-entry merge if a single entry contains >= 3 distinct date ranges on separate lines
      const datedLineCount = entry.lines.filter(
        (l) => analyzeLineDates(l.text, now).recognized.length > 0
      ).length;
      if (sec !== "certifications" && datedLineCount >= 3) {
        crossEntryAmbiguities += 1;
      }
    }

    sectionSummaries[sec] = {
      entryCount: entries.length,
      datedEntryCount: secDatedEntries,
      hasDates: secDatedEntries > 0 || Boolean(dateSignals?.datedSectionCoverage?.find((d) => d.section === sec)?.hasDates),
    };
  }

  const sectionsWithDatesCount = presentDatedSections.filter(
    (s) => sectionSummaries[s]?.hasDates
  ).length;

  const absentOptionalSections = ["experience", "projects", "certifications"].filter(
    (s) => !presentDatedSections.includes(s)
  );

  return {
    usedCoordinates: hasCoordLines,
    presentDatedSections,
    sectionsWithDatesCount,
    totalEntriesEvaluated,
    entriesWithDates,
    rightAlignedDateEntries,
    multilineEntries,
    expectedGraduationEntries,
    eduTotalEntries,
    eduWithDegreeAndInst,
    expTotalEntries,
    expWithRoleOrOrg,
    projTotalEntries,
    crossEntryAmbiguities,
    absentOptionalSections,
    sectionSummaries,
  };
};

module.exports = {
  assessStructuredFieldAssociation,
  segmentSectionEntries,
};
