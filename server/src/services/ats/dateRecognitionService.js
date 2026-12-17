const MONTH_MAP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const MONTH_NAME_SRC =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const PRESENT_TOKENS = "(?:present|current|ongoing|now|till\\s+date|to\\s+date)";

const EXPECTED_PREFIX_REGEX =
  /\b(?:expected|anticipated|graduating|pursuing|est\.?)\s+(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+)?((?:19|20)\d{2})\b/gi;

const MONTH_YEAR_RANGE_REGEX = new RegExp(
  `\\b(${MONTH_NAME_SRC})\\s+((?:19|20)\\d{2})\\s*[-–—to]+\\s*(?:(${PRESENT_TOKENS})|(${MONTH_NAME_SRC})\\s+((?:19|20)\\d{2}))\\b`,
  "gi"
);

const NUMERIC_RANGE_REGEX = new RegExp(
  `\\b(0?[1-9]|1[0-2])\\/((?:19|20)\\d{2})\\s*[-–—to]+\\s*(?:(${PRESENT_TOKENS})|(0?[1-9]|1[0-2])\\/((?:19|20)\\d{2}))\\b`,
  "gi"
);

const YEAR_RANGE_REGEX = new RegExp(
  `\\b((?:19|20)\\d{2})\\s*[-–—to]+\\s*(?:(${PRESENT_TOKENS})|((?:19|20)\\d{2}))\\b`,
  "gi"
);

const SINGLE_MONTH_YEAR_REGEX = new RegExp(
  `\\b(${MONTH_NAME_SRC})\\s+((?:19|20)\\d{2})\\b`,
  "gi"
);

const SINGLE_NUMERIC_DATE_REGEX = /\b(0?[1-9]|1[0-2])\/((?:19|20)\d{2})\b/g;

// Standalone 4-digit year outside ID/postal/currency tokens (e.g. "SRM IST 2027", "Class XII 2022")
const SINGLE_YEAR_REGEX = /\b((?:19|20)\d{2})\b/g;
const NON_DATE_YEAR_PREFIX_REGEX =
  /(?:id|reg(?:istration)?|roll|cert(?:ificate)?|emp(?:loyee)?|ticket|pr|issue|port|pin|zip|code|inr|rs\.?|\$|no\.?|#)\s*[:#–—-]?\s*$/i;

// Malformed date fragments (e.g., month 13/2024, 00/2023, 202X - Present, Jan 2022 - ???)
const MALFORMED_DATE_PATTERNS = [
  /\b(?:1[3-9]|[2-9]\d|00)\/(?:19|20)\d{2}\b/g,
  /\b(?:19|20)\d[a-zA-Z?]\b/g,
  new RegExp(
    `\\b(?:${MONTH_NAME_SRC}|(?:19|20)\\d{2})\\s*[-–—]\\s*(?:\\?{2,}|n\\/a|tbd|invalid)\\b`,
    "gi"
  ),
];

const toComparableMonth = (year, month = 6) => year * 12 + month;

const resolveNowParts = (nowOrYear) => {
  if (typeof nowOrYear === "number" && Number.isFinite(nowOrYear)) {
    return { currentYear: nowOrYear, currentMonth: 12, currentDay: 31 };
  }
  const dt =
    nowOrYear instanceof Date && !Number.isNaN(nowOrYear.getTime())
      ? nowOrYear
      : new Date();
  return {
    currentYear: dt.getUTCFullYear(),
    currentMonth: dt.getUTCMonth() + 1,
    currentDay: dt.getUTCDate(),
  };
};

/**
 * Returns true strictly when a recognized date or range end lies after today.
 */
const isDateAfterToday = ({ year, month = null, day = null }, nowParts) => {
  if (!Number.isFinite(year)) return false;
  if (year > nowParts.currentYear) return true;
  if (year < nowParts.currentYear) return false;
  if (month !== null) {
    if (month > nowParts.currentMonth) return true;
    if (month < nowParts.currentMonth) return false;
  }
  if (day !== null && day > nowParts.currentDay) return true;
  return false;
};

const analyzeLineDates = (line, nowOrYear = new Date()) => {
  const nowParts = resolveNowParts(nowOrYear);
  const { currentYear } = nowParts;
  const recognized = [];
  const reversedWarnings = [];
  const malformedFragments = [];
  let expectedCount = 0;
  let presentCount = 0;

  let working = String(line || "");

  // 1. Expected graduation / anticipated future dates
  working = working.replace(EXPECTED_PREFIX_REGEX, (full, yearStr) => {
    const year = Number(yearStr);
    expectedCount += 1;
    recognized.push({
      kind: "expected_future",
      year,
      isFuture: year >= currentYear,
    });
    return " ".repeat(full.length);
  });

  // 2. Month-Year ranges
  working = working.replace(
    MONTH_YEAR_RANGE_REGEX,
    (full, m1, y1, presentTok, m2, y2) => {
      const startMonth = MONTH_MAP[m1.toLowerCase()] || 1;
      const startYear = Number(y1);
      if (presentTok) {
        presentCount += 1;
        recognized.push({ kind: "month_year_range", hasPresent: true, isFuture: false });
      } else {
        const endMonth = MONTH_MAP[m2.toLowerCase()] || 12;
        const endYear = Number(y2);
        if (toComparableMonth(endYear, endMonth) < toComparableMonth(startYear, startMonth)) {
          reversedWarnings.push(
            `Parseable but reversed date range detected (${startYear} after ${endYear})`
          );
        }
        recognized.push({
          kind: "month_year_range",
          hasPresent: false,
          endYear,
          endMonth,
          isFuture: isDateAfterToday({ year: endYear, month: endMonth }, nowParts),
        });
      }
      return " ".repeat(full.length);
    }
  );

  // 3. Numeric MM/YYYY ranges
  working = working.replace(
    NUMERIC_RANGE_REGEX,
    (full, m1, y1, presentTok, m2, y2) => {
      const startMonth = Number(m1);
      const startYear = Number(y1);
      if (presentTok) {
        presentCount += 1;
        recognized.push({ kind: "numeric_range", hasPresent: true, isFuture: false });
      } else {
        const endMonth = Number(m2);
        const endYear = Number(y2);
        if (toComparableMonth(endYear, endMonth) < toComparableMonth(startYear, startMonth)) {
          reversedWarnings.push(
            `Parseable but reversed numeric date range detected (${startYear} after ${endYear})`
          );
        }
        recognized.push({
          kind: "numeric_range",
          hasPresent: false,
          endYear,
          endMonth,
          isFuture: isDateAfterToday({ year: endYear, month: endMonth }, nowParts),
        });
      }
      return " ".repeat(full.length);
    }
  );

  // 4. Year-Year / Year-Present ranges
  working = working.replace(YEAR_RANGE_REGEX, (full, y1, presentTok, y2) => {
    const startYear = Number(y1);
    if (presentTok) {
      presentCount += 1;
      recognized.push({ kind: "year_range", hasPresent: true, isFuture: false });
    } else {
      const endYear = Number(y2);
      if (endYear < startYear) {
        reversedWarnings.push(
          `Parseable but reversed year range detected (${startYear}-${endYear})`
        );
      }
      recognized.push({
        kind: "year_range",
        hasPresent: false,
        endYear,
        isFuture: isDateAfterToday({ year: endYear }, nowParts),
      });
    }
    return " ".repeat(full.length);
  });

  // 5. Single Month-Year or MM/YYYY dates
  working = working.replace(SINGLE_MONTH_YEAR_REGEX, (full, mStr, yStr) => {
    const year = Number(yStr);
    const month = MONTH_MAP[String(mStr || "").toLowerCase()] || null;
    recognized.push({
      kind: "month_year",
      year,
      month,
      isFuture: isDateAfterToday({ year, month }, nowParts),
    });
    return " ".repeat(full.length);
  });

  working = working.replace(SINGLE_NUMERIC_DATE_REGEX, (full, mStr, yStr) => {
    const year = Number(yStr);
    const month = Number(mStr);
    recognized.push({
      kind: "numeric_date",
      year,
      month,
      isFuture: isDateAfterToday({ year, month }, nowParts),
    });
    return " ".repeat(full.length);
  });

  // 5b. Mask malformed fragments BEFORE matching standalone 4-digit years
  // (e.g. avoid extracting "2024" from malformed "13/2024 - ???")
  for (const pat of MALFORMED_DATE_PATTERNS) {
    working = working.replace(pat, (full) => {
      malformedFragments.push(full);
      return " ".repeat(full.length);
    });
  }

  // 6. Standalone 4-digit years (e.g. "SRM IST — Campus 2027", "Class XII 2022")
  working = working.replace(SINGLE_YEAR_REGEX, (full, yStr, offset, src) => {
    const year = Number(yStr);
    if (year < 1970 || year > currentYear + 10) return full;
    const before = src.slice(Math.max(0, offset - 20), offset);
    if (NON_DATE_YEAR_PREFIX_REGEX.test(before) || /\/\s*$/.test(before)) return full;
    recognized.push({
      kind: "single_year",
      year,
      isFuture: isDateAfterToday({ year }, nowParts),
    });
    return " ".repeat(full.length);
  });

  const hasFutureDate =
    expectedCount > 0 || recognized.some((r) => Boolean(r.isFuture));

  return {
    recognized,
    reversedWarnings,
    malformedFragments,
    expectedCount,
    presentCount,
    hasFutureDate,
  };
};

const DATED_SECTIONS = ["education", "experience", "projects", "certifications"];

/**
 * Evaluates date parseability and section association separately from
 * chronological consistency, using dynamic current-date context.
 */
const evaluateDateSignals = ({
  resumeText,
  sectionBlocks = {},
  foundSections = [],
  now = new Date(),
}) => {
  const lines = String(resumeText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let recognizedCount = 0;
  let expectedGraduationCount = 0;
  let presentIndicatorCount = 0;
  let malformedCount = 0;
  const consistencyWarnings = [];

  for (const line of lines) {
    const res = analyzeLineDates(line, now);
    recognizedCount += res.recognized.length;
    expectedGraduationCount += res.expectedCount;
    presentIndicatorCount += res.presentCount;
    malformedCount += res.malformedFragments.length;
    consistencyWarnings.push(...res.reversedWarnings);
  }

  // Check section association + future-dated education entries without explicit "Expected" label
  const presentDatedSections = DATED_SECTIONS.filter((sec) =>
    foundSections.includes(sec)
  );
  const datedSectionCoverage = [];
  let futureDatedEducationCount = 0;

  for (const sec of presentDatedSections) {
    const secLines = Array.isArray(sectionBlocks[sec]) ? sectionBlocks[sec] : [];
    let secDates = 0;
    for (const line of secLines) {
      const res = analyzeLineDates(line, now);
      secDates += res.recognized.length;
      if (
        sec === "education" &&
        res.expectedCount === 0 &&
        (res.recognized.some((r) => r.isFuture) || res.presentCount > 0)
      ) {
        futureDatedEducationCount += 1;
      }
    }
    datedSectionCoverage.push({
      section: sec,
      hasDates: secDates > 0,
      dateCount: secDates,
    });
  }

  if (expectedGraduationCount === 0 && futureDatedEducationCount > 0) {
    expectedGraduationCount = futureDatedEducationCount;
  }

  const sectionsWithDatesCount = datedSectionCoverage.filter(
    (s) => s.hasDates
  ).length;

  return {
    recognizedCount,
    expectedGraduationCount,
    presentIndicatorCount,
    malformedCount,
    consistencyWarnings: [...new Set(consistencyWarnings)],
    presentDatedSections,
    sectionsWithDatesCount,
    datedSectionCoverage,
  };
};

module.exports = {
  evaluateDateSignals,
  analyzeLineDates,
  isDateAfterToday,
  resolveNowParts,
};
