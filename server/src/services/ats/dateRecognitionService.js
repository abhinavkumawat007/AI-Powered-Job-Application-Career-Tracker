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

const analyzeLineDates = (line, currentYear) => {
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
    recognized.push({ kind: "expected_future", year, future: year >= currentYear });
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
        recognized.push({ kind: "month_year_range", hasPresent: true });
      } else {
        const endMonth = MONTH_MAP[m2.toLowerCase()] || 12;
        const endYear = Number(y2);
        if (toComparableMonth(endYear, endMonth) < toComparableMonth(startYear, startMonth)) {
          reversedWarnings.push(
            `Parseable but reversed date range detected (${startYear} after ${endYear})`
          );
        }
        recognized.push({ kind: "month_year_range", hasPresent: false });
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
        recognized.push({ kind: "numeric_range", hasPresent: true });
      } else {
        const endMonth = Number(m2);
        const endYear = Number(y2);
        if (toComparableMonth(endYear, endMonth) < toComparableMonth(startYear, startMonth)) {
          reversedWarnings.push(
            `Parseable but reversed numeric date range detected (${startYear} after ${endYear})`
          );
        }
        recognized.push({ kind: "numeric_range", hasPresent: false });
      }
      return " ".repeat(full.length);
    }
  );

  // 4. Year-Year / Year-Present ranges
  working = working.replace(YEAR_RANGE_REGEX, (full, y1, presentTok, y2) => {
    const startYear = Number(y1);
    if (presentTok) {
      presentCount += 1;
      recognized.push({ kind: "year_range", hasPresent: true });
    } else {
      const endYear = Number(y2);
      if (endYear < startYear) {
        reversedWarnings.push(
          `Parseable but reversed year range detected (${startYear}-${endYear})`
        );
      }
      recognized.push({ kind: "year_range", hasPresent: false });
    }
    return " ".repeat(full.length);
  });

  // 5. Single Month-Year or MM/YYYY dates
  working = working.replace(SINGLE_MONTH_YEAR_REGEX, (full, _m, yStr) => {
    const year = Number(yStr);
    recognized.push({ kind: "month_year", year });
    return " ".repeat(full.length);
  });

  working = working.replace(SINGLE_NUMERIC_DATE_REGEX, (full, _m, yStr) => {
    const year = Number(yStr);
    recognized.push({ kind: "numeric_date", year });
    return " ".repeat(full.length);
  });

  // 6. Malformed fragments
  for (const pat of MALFORMED_DATE_PATTERNS) {
    const matches = working.match(pat) || [];
    for (const m of matches) {
      malformedFragments.push(m);
    }
  }

  return {
    recognized,
    reversedWarnings,
    malformedFragments,
    expectedCount,
    presentCount,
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
  const currentYear = now.getUTCFullYear();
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
    const res = analyzeLineDates(line, currentYear);
    recognizedCount += res.recognized.length;
    expectedGraduationCount += res.expectedCount;
    presentIndicatorCount += res.presentCount;
    malformedCount += res.malformedFragments.length;
    consistencyWarnings.push(...res.reversedWarnings);
  }

  // Check section association
  const presentDatedSections = DATED_SECTIONS.filter((sec) =>
    foundSections.includes(sec)
  );
  const datedSectionCoverage = [];

  for (const sec of presentDatedSections) {
    const secLines = Array.isArray(sectionBlocks[sec]) ? sectionBlocks[sec] : [];
    let secDates = 0;
    for (const line of secLines) {
      const res = analyzeLineDates(line, currentYear);
      secDates += res.recognized.length;
    }
    datedSectionCoverage.push({
      section: sec,
      hasDates: secDates > 0,
      dateCount: secDates,
    });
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
};
