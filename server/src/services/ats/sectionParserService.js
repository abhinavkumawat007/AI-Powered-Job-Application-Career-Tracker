const SECTION_HEADING_PATTERNS = {
  summary:
    /^(professional\s+summary|career\s+summary|executive\s+summary|summary|career\s+profile|profile|career\s+objective|objective|about(\s+me)?)\b[:\s-]*$/i,
  education:
    /^(education|academic\s+background|academic\s+qualifications|educational\s+qualifications|qualifications|academics)\b[:\s-]*$/i,
  skills:
    /^(technical\s+skills|technical\s+proficiencies|skills(\s*(&|and)\s*(tools|technologies))?|core\s+competencies|key\s+skills|proficiencies|technologies|tech\s+stack)\b[:\s-]*$/i,
  projects:
    /^(academic\s+projects|personal\s+projects|key\s+projects|selected\s+projects|technical\s+projects|projects)\b[:\s-]*$/i,
  experience:
    /^(work\s+experience|professional\s+experience|employment\s+history|employment|career\s+history|internship\s+experience|internships?|experience)\b[:\s-]*$/i,
  certifications:
    /^(professional\s+certifications|certifications?|certificates|licenses?\s*(&|and)\s*certifications?|courses?\s*(&|and)\s*certifications?|courses?)\b[:\s-]*$/i,
  achievements:
    /^(achievements?|awards?\s*(&|and)\s*achievements?|achievements?\s*(&|and)\s*awards?|honors?\s*(&|and)\s*awards?|awards?\s*(&|and)\s*honors?|awards?|honors?|extracurricular(\s+activities)?|co-?curricular(\s+activities)?|activities)\b[:\s-]*$/i,
  publications:
    /^(research\s+publications?|publications?|papers?)\b[:\s-]*$/i,
  research:
    /^(research(\s+(?:experience|work|interests))?|academic\s+research)\b[:\s-]*$/i,
  languages:
    /^(languages?|language\s+proficiency|spoken\s+languages?|known\s+languages?)\b[:\s-]*$/i,
  volunteer:
    /^(volunteer(?:\s+experience|\s+work)?|volunteering|community\s+service)\b[:\s-]*$/i,
  coursework:
    /^(relevant\s+coursework|coursework|relevant\s+courses?)\b[:\s-]*$/i,
  training:
    /^(professional\s+training|industrial\s+training|training|workshops?)\b[:\s-]*$/i,
};

const INLINE_HEADING_PREFIX_REGEX =
  /^(summary|professional\s+summary|objective|education|academic\s+background|skills|technical\s+skills|technical\s+proficiencies|experience|work\s+experience|professional\s+experience|internships?|projects|personal\s+projects|certifications?|achievements?|awards?\s*(?:&|and)\s*honors?|publications?|research|languages?|language\s+proficiency|volunteer(?:\s+experience)?|relevant\s+coursework|professional\s+training)\s*:\s+\S+/i;

/**
 * Heuristic to identify candidate heading-like lines that were NOT recognized
 * by SECTION_HEADING_PATTERNS (e.g., nonstandard creative headings like
 * "WHAT I KNOW" or "MY JOURNEY").
 */
const looksLikeUnrecognizedHeading = (line) => {
  const clean = line.replace(/[:\-–—|]+$/, "").trim();
  if (!clean || clean.length < 3 || clean.length > 35) return false;
  if (/[@./\\]|https?:/i.test(clean)) return false;
  if (/^[-•●▪◦*]/.test(line)) return false;
  if (/\d/.test(clean)) return false;

  const words = clean.split(/\s+/);
  if (words.length > 4) return false;

  // All uppercase short label or Title-Case short label ending with ":"
  const isAllCaps =
    clean === clean.toUpperCase() && /[A-Z]{3,}/.test(clean);
  const endsWithColon = /:\s*$/.test(line.trim());

  return isAllCaps || endsWithColon;
};

/**
 * Parses standalone section headings and groups subsequent lines under each section.
 */
const parseResumeSections = (resumeText) => {
  const rawLines = String(resumeText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const foundSections = [];
  const foundSet = new Set();
  const sectionBlocks = { header: [] };
  const unrecognizedHeadings = [];
  const inlineHeadings = [];
  const tabInterleavedHeadings = [];

  let currentSection = "header";

  for (const line of rawLines) {
    // Check if two headings or heading+body were spliced by a multi-column tab gap
    if (line.includes("\t")) {
      const cells = line
        .split(/\t+/)
        .map((c) => c.trim())
        .filter(Boolean);
      const matchedInCells = [];
      for (const cell of cells) {
        const cleanCell = cell.replace(/[:\-–—|]+$/, "").trim();
        for (const [key, pattern] of Object.entries(SECTION_HEADING_PATTERNS)) {
          if (cleanCell.length <= 45 && pattern.test(cleanCell)) {
            matchedInCells.push({ key, label: cleanCell });
            break;
          }
        }
      }

      if (matchedInCells.length > 0 && cells.length > 1) {
        tabInterleavedHeadings.push(line);
        for (const m of matchedInCells) {
          if (!foundSet.has(m.key)) {
            foundSet.add(m.key);
            foundSections.push(m.key);
          }
          if (!sectionBlocks[m.key]) sectionBlocks[m.key] = [];
        }
        currentSection = matchedInCells[matchedInCells.length - 1].key;
        continue;
      }
    }

    const cleanLine = line.replace(/[:\-–—|]+$/, "").trim();
    let matchedSection = null;

    // Standalone heading lines are concise and must not read like full sentences
    if (cleanLine.length <= 50 && !/[.!?]$/.test(cleanLine)) {
      for (const [key, pattern] of Object.entries(SECTION_HEADING_PATTERNS)) {
        if (pattern.test(cleanLine)) {
          matchedSection = key;
          break;
        }
      }
    }

    if (matchedSection) {
      if (!foundSet.has(matchedSection)) {
        foundSet.add(matchedSection);
        foundSections.push(matchedSection);
      }
      currentSection = matchedSection;
      if (!sectionBlocks[currentSection]) {
        sectionBlocks[currentSection] = [];
      }
      continue;
    }

    if (INLINE_HEADING_PREFIX_REGEX.test(line)) {
      inlineHeadings.push(line.split(":")[0].trim());
      const prefixKey = Object.entries(SECTION_HEADING_PATTERNS).find(([, pat]) =>
        pat.test(line.split(":")[0].trim())
      )?.[0];
      if (prefixKey && !foundSet.has(prefixKey)) {
        foundSet.add(prefixKey);
        foundSections.push(prefixKey);
      }
    } else if (
      currentSection !== "header" &&
      looksLikeUnrecognizedHeading(line)
    ) {
      unrecognizedHeadings.push(cleanLine);
      currentSection = "other";
      if (!sectionBlocks[currentSection]) {
        sectionBlocks[currentSection] = [];
      }
      continue;
    }

    sectionBlocks[currentSection].push(line);
  }

  return {
    foundSections,
    sectionBlocks,
    unrecognizedHeadings,
    inlineHeadings,
    tabInterleavedHeadings,
    rawLines,
  };
};

module.exports = {
  SECTION_HEADING_PATTERNS,
  parseResumeSections,
};
