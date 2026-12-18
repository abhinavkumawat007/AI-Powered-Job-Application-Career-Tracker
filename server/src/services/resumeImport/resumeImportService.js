const crypto = require("crypto");
const {
  DEFAULT_TEMPLATE_ID,
  BUILT_IN_SECTION_KEYS,
  createDefaultPersonalInfo,
  createDefaultSectionMeta,
  createDefaultTemplateSettings,
} = require("../../config/resumeTemplateConfig");
const {
  groupPageItemsIntoLines,
  markRunningHeadersAndFooters,
} = require("../ats/layoutAssessmentService");
const {
  SECTION_HEADING_PATTERNS,
  parseResumeSections,
} = require("../ats/sectionParserService");
const {
  extractPhoneCandidates,
  parseAndValidateUrl,
  classifyHttpUrl,
  normalizeContactUnicode,
} = require("../ats/contactExtractorService");
const { analyzeLineDates } = require("../ats/dateRecognitionService");
const { segmentSectionEntries } = require("../ats/fieldAssociationService");
const { stripBulletPrefix } = require("../resumeQuality/resumeContentParser");
const {
  buildValidatedCreatePayload,
  MAX_DOCUMENT_BYTES,
} = require("../../utils/resumeBuilderValidator");

const EMAIL_FINDER_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_FINDER_REGEX =
  /\b(?:(?:https?|ftp):\/\/|(?:mailto|javascript|data|file|vbscript):)[^\s<>")\]}]+|\b(?:www\.)?(?:linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_.-]+|github\.com\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?)\/?/gi;
const BULLET_LINE_REGEX = /^[-•●▪◦*→►]\s+/;

const CUSTOM_SECTION_DEFAULT_TITLES = Object.freeze({
  publications: "Publications",
  research: "Research Experience",
  volunteer: "Volunteer Experience",
  coursework: "Relevant Coursework",
  training: "Professional Training",
});

const MONTH_NAME_TOKEN =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const PRESENT_TOKEN = "(?:present|current|ongoing|now)";
const SINGLE_DATE_TOKEN = `(?:(?:expected|anticipated|graduating|est\\.?)\\s+(?:${MONTH_NAME_TOKEN}\\s+)?(?:19|20)\\d{2}|(?:${MONTH_NAME_TOKEN})\\s+(?:19|20)\\d{2}|(?:19|20)\\d{2}-(?:1[0-2]|0[1-9]|[1-9])|(?:1[0-2]|0[1-9]|[1-9])\\/(?:19|20)\\d{2}|(?:19|20)\\d{2})`;

const DATE_RANGE_EXTRACTOR_REGEX = new RegExp(
  `(${SINGLE_DATE_TOKEN})\\s*(?:[-–—]|\\bto\\b)\\s*(${PRESENT_TOKEN}|${SINGLE_DATE_TOKEN})`,
  "i"
);
const SINGLE_DATE_EXTRACTOR_REGEX = new RegExp(
  `\\b(${SINGLE_DATE_TOKEN})\\b`,
  "i"
);

const DEGREE_TOKEN_REGEX =
  /\b(?:b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?\s?c\.?a|b\.?\s?a\.?|b\.?\s?com|m\.?\s?tech|m\.?\s?e\.?|m\.?\s?sc|m\.?\s?c\.?a|m\.?\s?s\.?|m\.?\s?b\.?a|ph\.?\s?d|bachelor(?:'s)?(?:\s+of\s+[a-z &]+)?|master(?:'s)?(?:\s+of\s+[a-z &]+)?|doctorate|diploma|associate\s+degree|class\s+(?:x|xii|10|12))\b/i;

const INSTITUTION_LINE_REGEX =
  /\b(?:university|college|institute|school|academy|polytechnic|iit\b|nit\b|iiit\b|mit\b|stanford|harvard)\b/i;

const ACADEMIC_SCORE_REGEX =
  /(?:(?:cgpa|gpa|grade|percentage|marks|score)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?(?:\s*(?:\/\s*[0-9]+(?:\.[0-9]+)?|%|\s*(?:cgpa|gpa)))?)|([0-9]+(?:\.[0-9]+)?\s*(?:\/\s*(?:4(?:\.0)?|10(?:\.0)?|100)|%\b)))/i;

const ROLE_TITLE_HINT_REGEX =
  /\b(?:engineer|developer|intern|analyst|scientist|architect|consultant|manager|lead|associate|designer|specialist|coordinator|administrator|assistant|researcher|fellow)\b/i;

const TECH_STACK_LINE_REGEX =
  /^(?:tech(?:nical)?\s*stack|technologies|tools\s*used|stack|built\s*with)\s*[:\-]\s*(.+)$/i;

const LANGUAGE_PROFICIENCY_KEYWORDS =
  /^(native|fluent|proficient|advanced|intermediate|conversational|basic|beginner|elementary|bilingual|professional(?:\s+working)?)$/i;

const EXPLICIT_EMPLOYMENT_REGEX = Object.freeze([
  { label: "Internship", pattern: /\b(?:internship|summer\s+intern|software\s+intern|engineering\s+intern|intern)\b/i },
  { label: "Full-time", pattern: /\bfull[-\s]?time\b/i },
  { label: "Part-time", pattern: /\bpart[-\s]?time\b/i },
  { label: "Freelance", pattern: /\bfreelance(?:r)?\b/i },
  { label: "Contract", pattern: /\b(?:contract|contractor)\b/i },
  { label: "Research", pattern: /\bresearch\s+(?:assistant|intern|associate|fellow)\b/i },
]);

const makeStableId = (prefix, idx) =>
  `${prefix}_${idx + 1}_${crypto.randomBytes(3).toString("hex")}`;

const stripTrailingPunct = (s) =>
  String(s || "")
    .replace(/^[\s,;|–—-]+|[\s,;|–—-]+$/g, "")
    .trim();

const normalizeSpaces = (s) =>
  normalizeContactUnicode(String(s || ""))
    .replace(/\t+/g, " ")
    .replace(/[ \u00A0]+/g, " ")
    .trim();

const detectUnsupportedExportScripts = (value, locationPrefix = "", out = []) => {
  if (typeof value === "string") {
    for (const ch of value) {
      const cp = ch.codePointAt(0);
      if (cp === undefined) continue;
      const isRtl =
        (cp >= 0x0590 && cp <= 0x08ff) ||
        (cp >= 0xfb1d && cp <= 0xfdff) ||
        (cp >= 0xfe70 && cp <= 0xfeff) ||
        cp === 0x200e ||
        cp === 0x200f ||
        (cp >= 0x202a && cp <= 0x202e);
      const isCjk =
        (cp >= 0x4e00 && cp <= 0x9fff) ||
        (cp >= 0x3400 && cp <= 0x4dbf) ||
        (cp >= 0x3040 && cp <= 0x30ff) ||
        (cp >= 0xac00 && cp <= 0xd7af);
      const isIndicOrOtherComplex =
        (cp >= 0x0900 && cp <= 0x109f) || (cp >= 0x1780 && cp <= 0x17ff);
      const isEmoji = cp >= 0x1f000 && cp <= 0x1faff;

      if (isRtl || isCjk || isIndicOrOtherComplex || isEmoji) {
        out.push({
          char: ch,
          location: locationPrefix || "Imported text",
          reason: isRtl
            ? "Right-to-left script lacks BiDi shaping in PDF export"
            : isCjk
              ? "CJK characters are unsupported in Liberation Sans PDF export"
              : isIndicOrOtherComplex
                ? "Complex script lacks OpenType shaping in PDF export"
                : "Emoji pictographs are unsupported in monochrome Liberation Sans PDF export",
        });
        if (out.length >= 12) return out;
      }
    }
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((v, idx) =>
      detectUnsupportedExportScripts(v, `${locationPrefix}[${idx}]`, out)
    );
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "id" || k === "templateId" || k === "sectionMeta" || k === "templateSettings") {
        continue;
      }
      detectUnsupportedExportScripts(
        v,
        locationPrefix ? `${locationPrefix}.${k}` : k,
        out
      );
      if (out.length >= 12) break;
    }
  }
  return out;
};

/**
 * Reconstructs reading order on a coordinate page while distinguishing right-aligned
 * dates/metadata, full-width headings, and true two-column vertical bands.
 */
const reconstructCoordinatePageLines = (coordLines = [], pageWidth = 595) => {
  // Infer an actual vertical column gutter from candidate 2-cell rows when present (e.g. 1/3 sidebar or 50/50 split)
  const gutterCandidates = [];
  for (const l of coordLines) {
    if (l.isRunningHeaderFooter || !Array.isArray(l.cells) || l.cells.length !== 2) continue;
    const left = l.cells[0];
    const right = l.cells[1];
    if (!left?.text || !right?.text) continue;
    const rightTrim = right.text.trim();
    const isShortMetadata =
      rightTrim.length <= 36 &&
      (analyzeLineDates(rightTrim).recognized.length > 0 ||
        /^(?:cgpa|gpa|percentage|grade|score)\b/i.test(rightTrim));
    if (isShortMetadata) continue;
    const gap = right.xMin - left.xMax;
    const mid = (left.xMax + right.xMin) / 2;
    if (gap >= 24 && mid >= pageWidth * 0.25 && mid <= pageWidth * 0.65) {
      gutterCandidates.push(mid);
    }
  }
  gutterCandidates.sort((a, b) => a - b);
  const splitX =
    gutterCandidates.length >= 3
      ? gutterCandidates[Math.floor(gutterCandidates.length / 2)]
      : pageWidth * 0.45;

  const result = [];
  let multiColumnBandDetected = false;
  let uncertainColumnSplits = 0;

  let i = 0;
  while (i < coordLines.length) {
    const line = coordLines[i];
    const isGenuineTwoColRow = (l) => {
      if (l.isRunningHeaderFooter) return false;
      if (!Array.isArray(l.cells) || l.cells.length !== 2) return false;
      const left = l.cells[0];
      const right = l.cells[1];
      if (!left?.text || !right?.text) return false;
      // Preserve single-entry right-aligned dates/grades/locations on unified lines
      const rightTrim = right.text.trim();
      const rightIsTrueDateOrScore =
        rightTrim.length <= 36 &&
        (analyzeLineDates(rightTrim).recognized.length > 0 ||
          /^(?:cgpa|gpa|percentage|grade|score)\b/i.test(rightTrim));
      if (rightIsTrueDateOrScore) return false;
      return left.xMax <= splitX + 18 && right.xMin >= splitX - 18;
    };

    if (!isGenuineTwoColRow(line)) {
      result.push({
        page: line.page,
        text: line.text,
        rightAlignedText: line.rightAlignedText || null,
        hasRightAlignedPair: Boolean(line.hasRightAlignedPair),
        isRunningHeaderFooter: Boolean(line.isRunningHeaderFooter),
        columnOrigin: "full",
      });
      i += 1;
      continue;
    }

    // Collect contiguous two-column band lines cleanly
    const bandStart = i;
    while (i < coordLines.length && isGenuineTwoColRow(coordLines[i])) {
      i += 1;
    }
    const band = coordLines.slice(bandStart, i);

    if (band.length >= 3) {
      multiColumnBandDetected = true;
      for (const bLine of band) {
        result.push({
          page: bLine.page,
          text: bLine.cells[0].text,
          rightAlignedText: null,
          hasRightAlignedPair: false,
          isRunningHeaderFooter: false,
          columnOrigin: "left",
        });
      }
      for (const bLine of band) {
        result.push({
          page: bLine.page,
          text: bLine.cells[1].text,
          rightAlignedText: null,
          hasRightAlignedPair: false,
          isRunningHeaderFooter: false,
          columnOrigin: "right",
        });
      }
    } else {
      // Short 1–2 line horizontal split -> avoid splitting tables/contacts recklessly
      if (band.length === 2) uncertainColumnSplits += 1;
      for (const bLine of band) {
        result.push({
          page: bLine.page,
          text: bLine.text,
          rightAlignedText: bLine.rightAlignedText || null,
          hasRightAlignedPair: Boolean(bLine.hasRightAlignedPair),
          isRunningHeaderFooter: Boolean(bLine.isRunningHeaderFooter),
          columnOrigin: "mixed",
        });
      }
    }
  }

  return { lines: result, multiColumnBandDetected, uncertainColumnSplits };
};

/**
 * Produces ordered line blocks across all pages with strict block IDs and confirmed
 * non-content tracking (never discarding page 1 content or unverified repeated headers).
 */
const buildSourceBlocksFromExtraction = (extraction) => {
  const pageTexts = Array.isArray(extraction.pages) ? extraction.pages : [];
  const totalPages = Math.max(
    Number(extraction.totalPages || 0),
    pageTexts.length
  );
  const pageTypes = Array.isArray(extraction.pageTypes)
    ? extraction.pageTypes
    : [];
  const geomPages = Array.isArray(extraction.geometry?.pages)
    ? extraction.geometry.pages
    : [];

  const allCoordLines = [];
  for (let idx = 0; idx < geomPages.length; idx += 1) {
    const gPage = geomPages[idx];
    if (gPage && Array.isArray(gPage.items) && gPage.items.length > 0) {
      allCoordLines.push(...groupPageItemsIntoLines(gPage));
    }
  }
  if (allCoordLines.length > 0) {
    markRunningHeadersAndFooters(allCoordLines, totalPages);
  }

  const linesByPageNum = new Map();
  for (const cl of allCoordLines) {
    if (!linesByPageNum.has(cl.page)) linesByPageNum.set(cl.page, []);
    linesByPageNum.get(cl.page).push(cl);
  }

  const blocks = [];
  const excludedNonContent = [];
  const unreadablePages = [];
  const geometryUnverifiedPages = [];
  let multiColumnApplied = false;
  let uncertainColumnCount = 0;
  let seq = 1;
  const seenPage1MarginTexts = new Set();

  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    const pageType = pageTypes.find((p) => p.pageNumber === pageNum);
    const plainText = String(pageTexts[pageNum - 1] || "").trim();

    if (
      pageType &&
      (pageType.contentType === "image_only" ||
        pageType.contentType === "vector_outlined") &&
      !plainText
    ) {
      unreadablePages.push({
        page: pageNum,
        contentType: pageType.contentType,
        reason:
          pageType.contentType === "image_only"
            ? "Image-only scanned page without selectable text (OCR is not enabled)."
            : "Vector-outlined graphics page without selectable text.",
      });
      continue;
    }

    const rawCoord = linesByPageNum.get(pageNum);
    let orderedPageLines = [];

    if (rawCoord && rawCoord.length > 0) {
      const gPage = geomPages.find((gp) => gp.pageNumber === pageNum);
      const recon = reconstructCoordinatePageLines(
        rawCoord,
        gPage?.width || 595
      );
      if (recon.multiColumnBandDetected) multiColumnApplied = true;
      uncertainColumnCount += recon.uncertainColumnSplits;
      orderedPageLines = recon.lines;
    } else {
      if (
        extraction.geometry?.exceededScanLimit &&
        pageNum > (extraction.geometry?.scanLimit || 10)
      ) {
        geometryUnverifiedPages.push(pageNum);
      }
      orderedPageLines = plainText
        .split(/\r?\n/)
        .map((t) => normalizeSpaces(t))
        .filter(Boolean)
        .map((t) => ({
          page: pageNum,
          text: t,
          rightAlignedText: null,
          hasRightAlignedPair: false,
          isRunningHeaderFooter: false,
          columnOrigin: "plain",
        }));
    }

    for (const lineObj of orderedPageLines) {
      const clean = normalizeSpaces(lineObj.text);
      if (!clean) continue;

      if (
        lineObj.isRunningHeaderFooter ||
        /^(?:page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+)$/i.test(clean)
      ) {
        const isPageNumOnly =
          /^(?:page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+|\d{1,2})$/i.test(
            clean
          );
        if (isPageNumOnly) {
          excludedNonContent.push({
            page: pageNum,
            text: clean,
            reason: "confirmed_page_number",
          });
          continue;
        }
        const sig = clean.toLowerCase();
        if (pageNum === 1) {
          seenPage1MarginTexts.add(sig);
        } else if (seenPage1MarginTexts.has(sig)) {
          excludedNonContent.push({
            page: pageNum,
            text: clean,
            reason: "repeated_margin_header_footer",
          });
          continue;
        }
      }

      blocks.push({
        id: `blk_${seq++}`,
        page: pageNum,
        text: clean,
        rightAlignedText: lineObj.rightAlignedText
          ? normalizeSpaces(lineObj.rightAlignedText)
          : null,
        hasRightAlignedPair: Boolean(lineObj.hasRightAlignedPair),
        columnOrigin: lineObj.columnOrigin,
      });
    }
  }

  return {
    blocks,
    excludedNonContent,
    unreadablePages,
    geometryUnverifiedPages,
    totalPages,
    multiColumnApplied,
    uncertainColumnCount,
  };
};

const matchHeadingKey = (lineText) => {
  const clean = String(lineText || "")
    .replace(/[:\-–—|]+$/, "")
    .trim();
  if (!clean || clean.length > 50 || /[.!?]$/.test(clean)) return null;
  for (const [key, pattern] of Object.entries(SECTION_HEADING_PATTERNS)) {
    if (pattern.test(clean)) {
      return { key, title: clean };
    }
  }
  return null;
};

const looksLikeCustomHeading = (lineText) => {
  const clean = String(lineText || "")
    .replace(/[:\-–—|]+$/, "")
    .trim();
  if (!clean || clean.length < 3 || clean.length > 42) return null;
  if (/[@./\\]|https?:/i.test(clean) || BULLET_LINE_REGEX.test(lineText)) {
    return null;
  }
  if (/\d/.test(clean)) return null;
  const words = clean.split(/\s+/);
  if (words.length > 4) return null;
  const isAllCaps = clean === clean.toUpperCase() && /[A-Z]{3,}/.test(clean);
  const endsColon = /:\s*$/.test(String(lineText || "").trim());
  if (isAllCaps || endsColon) return clean;
  return null;
};

const extractRangeOrSingleDates = (rawText, { allowPresent = true, allowExpected = true } = {}) => {
  const text = normalizeSpaces(rawText);
  if (!text) {
    return {
      startDate: "",
      endDate: "",
      isPresent: false,
      remainder: "",
      ambiguous: false,
    };
  }

  const rangeMatch = text.match(DATE_RANGE_EXTRACTOR_REGEX);
  if (rangeMatch && rangeMatch.index !== undefined) {
    const startRaw = rangeMatch[1].trim();
    let endRaw = rangeMatch[2].trim();
    const isPresent = /^(?:present|current|ongoing|now)$/i.test(endRaw);
    if (isPresent) {
      endRaw = allowPresent ? "Present" : "";
    }
    const cleanExpected = (s) =>
      allowExpected ? s.replace(/^(?:anticipated|graduating|est\.?)\s+/i, "Expected ") : s;

    const startDate = cleanExpected(startRaw);
    const endDate = isPresent ? endRaw : cleanExpected(endRaw);
    const remainder = stripTrailingPunct(
      `${text.slice(0, rangeMatch.index)} ${text.slice(rangeMatch.index + rangeMatch[0].length)}`.replace(
        /\(\s*\)|\[\s*\]/g,
        " "
      )
    );
    return { startDate, endDate, isPresent, remainder, ambiguous: false };
  }

  const singleMatch = text.match(SINGLE_DATE_EXTRACTOR_REGEX);
  if (singleMatch && singleMatch.index !== undefined) {
    let token = singleMatch[1].trim();
    if (/^(?:anticipated|graduating|est\.?)\s+/i.test(token)) {
      token = allowExpected
        ? token.replace(/^(?:anticipated|graduating|est\.?)\s+/i, "Expected ")
        : token.replace(/^(?:expected|anticipated|graduating|est\.?)\s+/i, "");
    }
    const isExpectedFuture = /^expected\s+/i.test(token);
    const check = analyzeLineDates(text);
    const isEndLikely =
      isExpectedFuture ||
      /\b(?:graduated|graduation|completed|issued|expires?|exp\.?)\b/i.test(text);
    const remainder = stripTrailingPunct(
      `${text.slice(0, singleMatch.index)} ${text.slice(singleMatch.index + singleMatch[0].length)}`.replace(
        /\(\s*\)|\[\s*\]/g,
        " "
      )
    );
    return {
      startDate: isEndLikely ? "" : token,
      endDate: isEndLikely ? token : "",
      isPresent: false,
      remainder,
      ambiguous: !isEndLikely && check.recognized.length === 1 && !/\d{4}/.test(remainder),
    };
  }

  return {
    startDate: "",
    endDate: "",
    isPresent: false,
    remainder: text,
    ambiguous: false,
  };
};

const reconstructSectionBulletsAndProse = (entryBlocks = []) => {
  const bullets = [];
  const prose = [];

  for (const b of entryBlocks) {
    const raw = b.text;
    if (BULLET_LINE_REGEX.test(raw)) {
      bullets.push({
        text: stripBulletPrefix(raw),
        blockIds: [b.id],
      });
      continue;
    }

    // Wrapped bullet continuation line: lowercase start or continuation following a bullet
    if (
      bullets.length > 0 &&
      /^[a-z0-9(,"'`]/.test(raw) &&
      !TECH_STACK_LINE_REGEX.test(raw) &&
      analyzeLineDates(raw).recognized.length === 0
    ) {
      const prev = bullets[bullets.length - 1];
      prev.text = `${prev.text} ${raw}`.trim();
      prev.blockIds.push(b.id);
      continue;
    }

    prose.push(b);
  }

  return { bullets, prose };
};

const collectAllValidatedUrls = (fullText, pdfLinks = []) => {
  const urls = [];
  const seen = new Set();

  const register = (rawUrl, source, label = "") => {
    const parsed = parseAndValidateUrl(rawUrl);
    if (!parsed.valid) return;
    if (parsed.isMailto) return;
    if (seen.has(parsed.dedupKey)) return;
    seen.add(parsed.dedupKey);
    const kind = classifyHttpUrl(parsed, label);
    const normalizedUrl =
      parsed.parsed.pathname === "/" && !parsed.parsed.search && !parsed.parsed.hash
        ? parsed.parsed.origin
        : parsed.parsed.toString();
    urls.push({
      url: normalizedUrl,
      kind,
      label: String(label || "").trim(),
      source,
      segments: parsed.segments || [],
    });
  };

  for (const link of Array.isArray(pdfLinks) ? pdfLinks : []) {
    if (typeof link === "string") register(link, "annotation");
    else if (link && typeof link === "object") {
      register(link.url || link.uri || "", "annotation", link.text || link.title || "");
    }
  }

  const textMatches = String(fullText || "").match(URL_FINDER_REGEX) || [];
  for (const raw of textMatches) {
    register(raw, "text");
  }

  return urls;
};

/**
 * Deterministic-first resume PDF importer preserving candidate facts, original text,
 * explicit uncertainty, and full source-block accounting. Zero AI calls and zero DB writes.
 */
const parsePdfToResumeImportPreview = ({
  extraction,
  originalFilename = "imported-resume.pdf",
}) => {
  if (!extraction || !extraction.readable || !extraction.hasMeaningfulText) {
    const err = new Error(
      extraction?.errorMessage ||
        "Could not extract readable text from this PDF. Please upload a valid text-based PDF."
    );
    err.statusCode = 400;
    err.errorType = extraction?.errorType || "unreadable_pdf";
    return { ok: false, error: err };
  }

  const {
    blocks,
    excludedNonContent,
    unreadablePages,
    geometryUnverifiedPages,
    totalPages,
    multiColumnApplied,
    uncertainColumnCount,
  } = buildSourceBlocksFromExtraction(extraction);

  const blockStatus = new Map();
  blocks.forEach((b) => blockStatus.set(b.id, { status: "unmapped", path: null }));

  const fieldsRequiringReview = [];
  const ambiguousAssociations = [];
  const excessUnmappedBlocks = [];

  const markMapped = (ids, path) => {
    for (const id of ids || []) {
      const curr = blockStatus.get(id);
      if (curr && curr.status === "unmapped") {
        blockStatus.set(id, { status: "mapped", path });
      }
    }
  };
  const markAmbiguous = (ids, sectionKey, path, reason, excerpt, page) => {
    for (const id of ids || []) {
      const curr = blockStatus.get(id);
      if (curr && curr.status === "unmapped") {
        blockStatus.set(id, { status: "ambiguous", path });
      }
    }
    fieldsRequiringReview.push({
      sectionKey,
      fieldPath: path,
      reason,
      sourceExcerpt: String(excerpt || "").slice(0, 180),
      page: page || 1,
    });
  };

  // Partition reconstructed blocks cleanly by top-level section headings
  const sectionsOrderRecovered = [];
  const buckets = {
    header: [],
    builtIn: {},
    custom: [], // [{ id, key, title, blocks }]
  };

  let currentTarget = { kind: "header", key: "header" };
  let customCounter = 0;

  for (const blk of blocks) {
    // Check inline heading (but NEVER steal "Languages: C++, Java" category rows inside technicalSkills!)
    const inlineMatch = blk.text.match(
      /^(summary|professional\s+summary|objective|education|skills|technical\s+skills|technologies|experience|work\s+experience|projects|certifications?|achievements?|languages?)\s*:\s+(.+)$/i
    );
    if (
      inlineMatch &&
      currentTarget.kind !== "header" &&
      !(currentTarget.key === "technicalSkills" && /^languages?$/i.test(inlineMatch[1]))
    ) {
      const hInfo = matchHeadingKey(inlineMatch[1]);
      if (hInfo) {
        const mappedKey = hInfo.key === "skills" ? "technicalSkills" : hInfo.key;
        if (!buckets.builtIn[mappedKey]) {
          buckets.builtIn[mappedKey] = [];
          sectionsOrderRecovered.push(mappedKey);
        }
        buckets.builtIn[mappedKey].push({
          ...blk,
          text: inlineMatch[2].trim(),
        });
        currentTarget = { kind: "builtIn", key: mappedKey };
        continue;
      }
    }

    const stdHeading = matchHeadingKey(blk.text);
    if (stdHeading) {
      markMapped([blk.id], `heading.${stdHeading.key}`);
      if (
        ["publications", "research", "volunteer", "coursework", "training"].includes(
          stdHeading.key
        )
      ) {
        const secId = `sec_${stdHeading.key}_${++customCounter}`;
        const bucket = {
          id: secId,
          title: CUSTOM_SECTION_DEFAULT_TITLES[stdHeading.key] || stdHeading.title,
          blocks: [],
          page: blk.page,
        };
        buckets.custom.push(bucket);
        sectionsOrderRecovered.push(secId);
        currentTarget = { kind: "custom", bucket };
      } else {
        const mappedKey =
          stdHeading.key === "skills" ? "technicalSkills" : stdHeading.key;
        if (!buckets.builtIn[mappedKey]) {
          buckets.builtIn[mappedKey] = [];
          sectionsOrderRecovered.push(mappedKey);
        }
        currentTarget = { kind: "builtIn", key: mappedKey };
      }
      continue;
    }

    const customTitle =
      currentTarget.kind !== "header" ? looksLikeCustomHeading(blk.text) : null;
    if (customTitle) {
      markMapped([blk.id], `heading.custom.${customCounter + 1}`);
      const secId = `sec_custom_${++customCounter}`;
      const bucket = {
        id: secId,
        title: customTitle.slice(0, 80),
        blocks: [],
        page: blk.page,
      };
      buckets.custom.push(bucket);
      sectionsOrderRecovered.push(secId);
      currentTarget = { kind: "custom", bucket };
      continue;
    }

    if (currentTarget.kind === "header") {
      buckets.header.push(blk);
    } else if (currentTarget.kind === "builtIn") {
      buckets.builtIn[currentTarget.key].push(blk);
    } else if (currentTarget.kind === "custom") {
      currentTarget.bucket.blocks.push(blk);
    }
  }

  // 1. Personal Info + Global Link Inventory
  const personalInfo = createDefaultPersonalInfo();
  const fullTextJoined = blocks.map((b) => b.text).join("\n");
  const allUrls = collectAllValidatedUrls(fullTextJoined, extraction.links || []);
  const consumedUrlSet = new Set();

  const headerLines = buckets.header.map((b) => b.text);
  const headerText = headerLines.join("\n");

  const headerEmail = (headerText.match(EMAIL_FINDER_REGEX) ||
    fullTextJoined.match(EMAIL_FINDER_REGEX) ||
    [])[0];
  if (headerEmail) {
    personalInfo.email = headerEmail.toLowerCase();
  }

  const phoneSignals = extractPhoneCandidates(headerText || fullTextJoined, headerLines);
  if (phoneSignals.phonesFoundCount > 0) {
    const phoneMatchCandidates =
      (headerText || fullTextJoined).match(
        /(?:\+\d{1,3}(?:[\s.-]?\(?\d{2,5}\)?){1,4}(?:[\s.-]?\d{2,6}){0,3}|(?:\(\d{2,5}\)[\s.-]?|\d{3,5}[\s.-])\d{3,5}[\s.-]?\d{3,5}|\b[6-9]\d{9}\b)/g
      ) || [];
    for (const cand of phoneMatchCandidates) {
      const cleanCand = cand.trim();
      const singleCheck = extractPhoneCandidates(cleanCand, [cleanCand]);
      if (singleCheck.phonesFoundCount > 0) {
        personalInfo.phone = cleanCand.slice(0, 40);
        break;
      }
    }
  }

  for (const urlObj of allUrls) {
    if (urlObj.kind === "linkedin_profile" && !personalInfo.linkedin) {
      personalInfo.linkedin = urlObj.url;
      consumedUrlSet.add(urlObj.url);
    } else if (urlObj.kind === "github_profile" && !personalInfo.github) {
      // Repository URLs (kind === "github_repository") are NEVER put here!
      personalInfo.github = urlObj.url;
      consumedUrlSet.add(urlObj.url);
    } else if (urlObj.kind === "personal_portfolio" && !personalInfo.portfolio) {
      personalInfo.portfolio = urlObj.url;
      consumedUrlSet.add(urlObj.url);
    }
  }

  // Parse name / location / professional title conservatively from header blocks
  for (let hIdx = 0; hIdx < buckets.header.length; hIdx += 1) {
    const hb = buckets.header[hIdx];
    let remainingText = hb.text;

    // Strip embedded email/phone/URL tokens cleanly before evaluating remaining header tokens
    remainingText = remainingText
      .replace(EMAIL_FINDER_REGEX, " ")
      .replace(URL_FINDER_REGEX, " ");
    if (personalInfo.phone) {
      remainingText = remainingText.replace(personalInfo.phone, " ");
    }

    const parts = remainingText
      .split(/[|•·]+/)
      .map((p) => stripTrailingPunct(p))
      .filter(Boolean);

    let consumedPartCount = 0;
    for (const part of parts) {
      const noPhoneDigits = part.replace(/[\d+\-()\s]/g, "").length === 0;
      if (noPhoneDigits && part.replace(/\D/g, "").length >= 10) {
        consumedPartCount += 1;
        continue;
      }
      if (
        !personalInfo.fullName &&
        hIdx <= 1 &&
        part.split(/\s+/).length >= 1 &&
        part.split(/\s+/).length <= 5 &&
        !/\d/.test(part) &&
        !ROLE_TITLE_HINT_REGEX.test(part) &&
        part.length <= 100
      ) {
        personalInfo.fullName = part;
        consumedPartCount += 1;
        continue;
      }
      if (
        !personalInfo.location &&
        /^[A-Za-z .'-]{2,45},\s*[A-Za-z .'-]{2,45}$/.test(part) &&
        !ROLE_TITLE_HINT_REGEX.test(part)
      ) {
        personalInfo.location = part.slice(0, 120);
        consumedPartCount += 1;
        continue;
      }
      if (
        !personalInfo.professionalTitle &&
        ROLE_TITLE_HINT_REGEX.test(part) &&
        part.length <= 120
      ) {
        personalInfo.professionalTitle = part;
        consumedPartCount += 1;
      }
    }

    if (
      consumedPartCount > 0 ||
      EMAIL_FINDER_REGEX.test(hb.text) ||
      URL_FINDER_REGEX.test(hb.text)
    ) {
      EMAIL_FINDER_REGEX.lastIndex = 0;
      URL_FINDER_REGEX.lastIndex = 0;
      markMapped([hb.id], "personalInfo");
    }
  }

  // Remaining unconsumed header URLs go cleanly into personalInfo.additionalLinks (up to 5)
  for (const urlObj of allUrls) {
    if (consumedUrlSet.has(urlObj.url)) continue;
    const inHeaderText = headerText.includes(urlObj.url.replace(/^https?:\/\//, ""));
    if (inHeaderText && urlObj.kind === "other" && personalInfo.additionalLinks.length < 5) {
      personalInfo.additionalLinks.push({
        id: makeStableId("lnk", personalInfo.additionalLinks.length),
        label: urlObj.label ? urlObj.label.slice(0, 60) : "Website",
        url: urlObj.url,
      });
      consumedUrlSet.add(urlObj.url);
    }
  }

  // 2. Summary (no silent truncation!)
  let summary = "";
  const sumBlocks = buckets.builtIn.summary || [];
  if (sumBlocks.length > 0) {
    summary = sumBlocks.map((b) => b.text).join("\n");
    markMapped(
      sumBlocks.map((b) => b.id),
      "summary"
    );
  }

  // 3. Education
  const education = [];
  const eduRawBlocks = buckets.builtIn.education || [];
  if (eduRawBlocks.length > 0) {
    const eduEntries = segmentSectionEntries(eduRawBlocks, "education");
    const consumedEduIds = new Set();
    eduEntries.forEach((entry, idx) => {
      const eIds = [];
      for (const line of entry.lines) {
        const matchBlk = eduRawBlocks.find((b) => b.text === line.text && !consumedEduIds.has(b.id));
        if (matchBlk) {
          consumedEduIds.add(matchBlk.id);
          eIds.push(matchBlk.id);
        }
      }

      if (education.length >= 15) {
        excessUnmappedBlocks.push({
          id: eIds[0] || `excess_edu_${idx}`,
          page: entry.lines[0]?.page || 1,
          text: entry.lines.map((l) => l.text).join("\n"),
          reason: "Exceeded maximum of 15 education entries.",
        });
        return;
      }

      let institution = "";
      let degree = "";
      let fieldOfStudy = "";
      let academicScore = "";
      let location = "";
      let startDate = "";
      let endDate = "";
      let currentlyStudying = false;
      const descNotes = [];

      for (const line of entry.lines) {
        let workingText = line.text;
        if (line.rightAlignedText) {
          const rDates = extractRangeOrSingleDates(line.rightAlignedText, {
            allowPresent: true,
            allowExpected: true,
          });
          if (!startDate && rDates.startDate) startDate = rDates.startDate;
          if (!endDate && rDates.endDate) endDate = rDates.endDate;
          if (rDates.isPresent) currentlyStudying = true;
          if (workingText.endsWith(line.rightAlignedText)) {
            workingText = workingText
              .slice(0, workingText.length - line.rightAlignedText.length)
              .trim();
          }
        }

        const inlineDates = extractRangeOrSingleDates(workingText, {
          allowPresent: true,
          allowExpected: true,
        });
        if (inlineDates.startDate || inlineDates.endDate) {
          if (!startDate && inlineDates.startDate) startDate = inlineDates.startDate;
          if (!endDate && inlineDates.endDate) endDate = inlineDates.endDate;
          if (inlineDates.isPresent) currentlyStudying = true;
          workingText = inlineDates.remainder;
        }

        const scoreMatch = workingText.match(ACADEMIC_SCORE_REGEX);
        if (scoreMatch && !academicScore) {
          academicScore = stripTrailingPunct(scoreMatch[1] || scoreMatch[2] || "");
          workingText = stripTrailingPunct(
            workingText.replace(scoreMatch[0], " ")
          );
        }

        if (!workingText) continue;

        const parts = workingText
          .split(/[|—–·]+|\s-\s/)
          .map((p) => stripTrailingPunct(p))
          .filter(Boolean);

        for (const part of parts) {
          if (INSTITUTION_LINE_REGEX.test(part) && !institution) {
            institution = part;
          } else if (DEGREE_TOKEN_REGEX.test(part) && !degree) {
            const degMatch = part.match(DEGREE_TOKEN_REGEX);
            const inFieldMatch = part.match(/\b(?:in|of)\s+([A-Za-z][A-Za-z &,.-]{2,80})$/i);
            if (inFieldMatch && degMatch) {
              degree = stripTrailingPunct(part.slice(0, inFieldMatch.index));
              fieldOfStudy = stripTrailingPunct(inFieldMatch[1]);
            } else {
              degree = part;
            }
          } else if (
            !location &&
            /^[A-Za-z .'-]{2,40},\s*[A-Za-z .'-]{2,40}$/.test(part)
          ) {
            location = part;
          } else if (!institution) {
            institution = part;
          } else {
            descNotes.push(part);
          }
        }
      }

      if (endDate === "Present") currentlyStudying = true;
      education.push({
        id: makeStableId("edu", idx),
        institution,
        degree,
        fieldOfStudy,
        location,
        startDate,
        endDate,
        currentlyStudying,
        academicScore,
        description: descNotes.join(" · "),
      });
      markMapped(eIds, `education[${education.length - 1}]`);
      if (!degree || !institution) {
        fieldsRequiringReview.push({
          sectionKey: "education",
          fieldPath: `education[${education.length - 1}]`,
          reason: "Education entry could not separate both institution and degree unambiguously.",
          sourceExcerpt: entry.lines.map((l) => l.text).join(" | ").slice(0, 180),
          page: entry.lines[0]?.page || 1,
        });
      }
    });
  }

  // 4. Technical Skills
  const technicalSkills = [];
  const skillBlocks = buckets.builtIn.technicalSkills || [];
  if (skillBlocks.length > 0) {
    const uncategorizedItems = [];
    const uncatBlockIds = [];

    for (const sb of skillBlocks) {
      const text = stripBulletPrefix(sb.text);
      const catMatch = text.match(/^([A-Za-z0-9 &/+._-]{2,60}):\s*(.+)$/);
      if (catMatch) {
        const category = catMatch[1].trim();
        const items = catMatch[2]
          .split(/[,;|]/)
          .map((t) => t.trim())
          .filter(Boolean);
        if (items.length > 0) {
          if (technicalSkills.length < 15) {
            const overflow = items.slice(30);
            technicalSkills.push({
              id: makeStableId("skl", technicalSkills.length),
              category,
              items: items.slice(0, 30),
            });
            markMapped([sb.id], `technicalSkills[${technicalSkills.length - 1}]`);
            if (overflow.length > 0) {
              excessUnmappedBlocks.push({
                id: `${sb.id}_ovf`,
                page: sb.page,
                text: `${category}: ${overflow.join(", ")}`,
                reason: "Exceeded maximum of 30 items per skill category.",
              });
            }
          } else {
            excessUnmappedBlocks.push({
              id: sb.id,
              page: sb.page,
              text: sb.text,
              reason: "Exceeded maximum of 15 skill categories.",
            });
          }
          continue;
        }
      }

      const items = text
        .split(/[,;|]/)
        .map((t) => t.trim())
        .filter(Boolean);
      uncategorizedItems.push(...items);
      uncatBlockIds.push(sb.id);
    }

    if (uncategorizedItems.length > 0) {
      if (technicalSkills.length < 15) {
        const kept = uncategorizedItems.slice(0, 30);
        const overflow = uncategorizedItems.slice(30);
        technicalSkills.push({
          id: makeStableId("skl", technicalSkills.length),
          category: "Technical Skills",
          items: kept,
        });
        markMapped(uncatBlockIds, `technicalSkills[${technicalSkills.length - 1}]`);
        if (overflow.length > 0) {
          excessUnmappedBlocks.push({
            id: `${uncatBlockIds[0]}_ovf`,
            page: skillBlocks[0]?.page || 1,
            text: overflow.join(", "),
            reason: "Exceeded maximum of 30 skill items.",
          });
        }
      } else {
        excessUnmappedBlocks.push({
          id: uncatBlockIds[0],
          page: skillBlocks[0]?.page || 1,
          text: uncategorizedItems.join(", "),
          reason: "Exceeded maximum of 15 skill categories.",
        });
      }
    }
  }

  // 5. Experience
  const experience = [];
  const expBlocks = buckets.builtIn.experience || [];
  if (expBlocks.length > 0) {
    const expEntries = segmentSectionEntries(expBlocks, "experience");
    const consumedExpIds = new Set();
    expEntries.forEach((entry, idx) => {
      const eIds = [];
      const entryBlockObjs = [];
      for (const line of entry.lines) {
        const bObj = expBlocks.find((b) => b.text === line.text && !consumedExpIds.has(b.id));
        if (bObj) {
          consumedExpIds.add(bObj.id);
          eIds.push(bObj.id);
          entryBlockObjs.push(bObj);
        }
      }

      if (experience.length >= 25) {
        excessUnmappedBlocks.push({
          id: eIds[0] || `excess_exp_${idx}`,
          page: entryBlockObjs[0]?.page || 1,
          text: entry.lines.map((l) => l.text).join("\n"),
          reason: "Exceeded maximum of 25 experience entries.",
        });
        return;
      }

      const { bullets: rawBullets, prose } = reconstructSectionBulletsAndProse(entryBlockObjs);
      let role = "";
      let organization = "";
      let employmentType = "";
      let location = "";
      let startDate = "";
      let endDate = "";
      let currentlyWorking = false;

      for (const pBlk of prose) {
        let workingText = pBlk.text;
        if (pBlk.rightAlignedText) {
          const rDates = extractRangeOrSingleDates(pBlk.rightAlignedText, {
            allowPresent: true,
            allowExpected: false,
          });
          if (!startDate && rDates.startDate) startDate = rDates.startDate;
          if (!endDate && rDates.endDate) endDate = rDates.endDate;
          if (rDates.isPresent) currentlyWorking = true;
          if (workingText.endsWith(pBlk.rightAlignedText)) {
            workingText = workingText
              .slice(0, workingText.length - pBlk.rightAlignedText.length)
              .trim();
          }
        }

        const inlineDates = extractRangeOrSingleDates(workingText, {
          allowPresent: true,
          allowExpected: false,
        });
        if (inlineDates.startDate || inlineDates.endDate) {
          if (!startDate && inlineDates.startDate) startDate = inlineDates.startDate;
          if (!endDate && inlineDates.endDate) endDate = inlineDates.endDate;
          if (inlineDates.isPresent) currentlyWorking = true;
          workingText = inlineDates.remainder;
        }

        for (const empRule of EXPLICIT_EMPLOYMENT_REGEX) {
          if (!employmentType && empRule.pattern.test(workingText)) {
            employmentType = empRule.label;
            break;
          }
        }

        const parts = workingText
          .split(/[|—–·]+|\s-\s/)
          .map((p) => stripTrailingPunct(p))
          .filter(Boolean);

        for (const part of parts) {
          if (/^(?:full[-\s]?time|part[-\s]?time|internship|freelance|contract|research)$/i.test(part)) {
            continue;
          }
          if (
            !location &&
            role &&
            organization &&
            /^[A-Za-z .'-]{2,40}(?:,\s*[A-Za-z .'-]{2,40})?$/.test(part)
          ) {
            location = part;
          } else if (!role && !organization) {
            if (ROLE_TITLE_HINT_REGEX.test(part)) {
              role = part;
            } else {
              organization = part;
            }
          } else if (!role) {
            role = part;
          } else if (!organization) {
            organization = part;
          } else if (!location && /^[A-Za-z .'-]+,\s*[A-Za-z .'-]+$/.test(part)) {
            location = part;
          } else {
            rawBullets.push({ text: part, blockIds: [pBlk.id] });
          }
        }
      }

      if (endDate === "Present") currentlyWorking = true;
      const keptBullets = rawBullets.slice(0, 12).map((b) => b.text);
      const overflowBullets = rawBullets.slice(12);

      experience.push({
        id: makeStableId("exp", idx),
        organization,
        role,
        employmentType, // Strictly explicit only; "" if unknown!
        location,
        startDate,
        endDate,
        currentlyWorking,
        bullets: keptBullets,
      });

      const mappedHere = eIds.filter(
        (id) => !overflowBullets.some((ob) => ob.blockIds.includes(id))
      );
      markMapped(mappedHere, `experience[${experience.length - 1}]`);

      if (!employmentType) {
        fieldsRequiringReview.push({
          sectionKey: "experience",
          fieldPath: `experience[${experience.length - 1}].employmentType`,
          reason: "Employment type not explicitly stated in PDF; left blank for review.",
          sourceExcerpt: `${role || organization}`.slice(0, 120),
          page: entryBlockObjs[0]?.page || 1,
        });
      }
      if (overflowBullets.length > 0) {
        excessUnmappedBlocks.push({
          id: overflowBullets[0].blockIds[0] || `exp_ovf_${idx}`,
          page: entryBlockObjs[0]?.page || 1,
          text: overflowBullets.map((b) => b.text).join("\n"),
          reason: "Exceeded maximum of 12 bullets per experience entry.",
        });
      }
    });
  }

  // 6. Projects (conservatively match repository & live URLs without guessing)
  const projects = [];
  const projBlocks = buckets.builtIn.projects || [];
  const repoUrlsPool = allUrls.filter(
    (u) => !consumedUrlSet.has(u.url) && (u.kind === "github_repository" || u.kind === "other_repository")
  );
  const liveUrlsPool = allUrls.filter(
    (u) => !consumedUrlSet.has(u.url) && u.kind === "other"
  );

  if (projBlocks.length > 0) {
    const projEntries = segmentSectionEntries(projBlocks, "projects");
    const consumedProjIds = new Set();
    projEntries.forEach((entry, idx) => {
      const eIds = [];
      const entryBlockObjs = [];
      for (const line of entry.lines) {
        const bObj = projBlocks.find((b) => b.text === line.text && !consumedProjIds.has(b.id));
        if (bObj) {
          consumedProjIds.add(bObj.id);
          eIds.push(bObj.id);
          entryBlockObjs.push(bObj);
        }
      }

      if (projects.length >= 25) {
        excessUnmappedBlocks.push({
          id: eIds[0] || `excess_prj_${idx}`,
          page: entryBlockObjs[0]?.page || 1,
          text: entry.lines.map((l) => l.text).join("\n"),
          reason: "Exceeded maximum of 25 project entries.",
        });
        return;
      }

      const { bullets: rawBullets, prose } = reconstructSectionBulletsAndProse(entryBlockObjs);
      let projectName = "";
      let technologies = [];
      let startDate = "";
      let endDate = "";
      let repositoryUrl = "";
      let liveUrl = "";

      for (const pBlk of prose) {
        let workingText = pBlk.text;
        const inlineUrls = workingText.match(URL_FINDER_REGEX) || [];
        for (const u of inlineUrls) {
          const parsed = parseAndValidateUrl(u);
          if (parsed.valid && !parsed.isMailto) {
            const k = classifyHttpUrl(parsed);
            const cleanUrl = parsed.parsed.toString();
            if ((k === "github_repository" || k === "other_repository") && !repositoryUrl) {
              repositoryUrl = cleanUrl;
              consumedUrlSet.add(cleanUrl);
            } else if (!liveUrl) {
              liveUrl = cleanUrl;
              consumedUrlSet.add(cleanUrl);
            }
          }
          workingText = workingText.replace(u, " ");
        }

        if (pBlk.rightAlignedText) {
          const rDates = extractRangeOrSingleDates(pBlk.rightAlignedText, {
            allowPresent: true,
            allowExpected: false,
          });
          if (!startDate && rDates.startDate) startDate = rDates.startDate;
          if (!endDate && rDates.endDate) endDate = rDates.endDate;
          if (workingText.endsWith(pBlk.rightAlignedText)) {
            workingText = workingText
              .slice(0, workingText.length - pBlk.rightAlignedText.length)
              .trim();
          }
        }

        const techMatch = workingText.match(TECH_STACK_LINE_REGEX);
        if (techMatch) {
          technologies.push(
            ...techMatch[1]
              .split(/[,;|]/)
              .map((t) => t.trim())
              .filter(Boolean)
          );
          continue;
        }

        const inlineDates = extractRangeOrSingleDates(workingText, {
          allowPresent: true,
          allowExpected: false,
        });
        if (inlineDates.startDate || inlineDates.endDate) {
          if (!startDate && inlineDates.startDate) startDate = inlineDates.startDate;
          if (!endDate && inlineDates.endDate) endDate = inlineDates.endDate;
          workingText = inlineDates.remainder;
        }

        const cleaned = stripTrailingPunct(workingText);
        if (!cleaned) continue;
        if (!projectName) {
          const cleanTitle = cleaned.replace(/\s*\((?:Repository|Live)\)\s*/gi, " ").trim();
          const splitTitle = cleanTitle.split(/\s+[|—–]\s+/);
          projectName = splitTitle[0].trim();
          if (splitTitle[1] && !TECH_STACK_LINE_REGEX.test(splitTitle[1])) {
            const candidateStack = splitTitle[1]
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            if (candidateStack.length >= 2) {
              technologies.push(...candidateStack);
            }
          }
        } else {
          rawBullets.push({ text: cleaned, blockIds: [pBlk.id] });
        }
      }

      // Slug-based annotation matching strictly when repo slug shares meaningful project tokens
      if (!repositoryUrl && projectName) {
        const nameTokens = projectName
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 3);
        const matchedRepos = repoUrlsPool.filter((ru) => {
          if (consumedUrlSet.has(ru.url)) return false;
          const slug = String(ru.segments[1] || "").toLowerCase();
          return nameTokens.some((tok) => slug.includes(tok));
        });
        if (matchedRepos.length === 1) {
          repositoryUrl = matchedRepos[0].url;
          consumedUrlSet.add(matchedRepos[0].url);
        } else if (matchedRepos.length > 1) {
          ambiguousAssociations.push({
            sectionKey: "projects",
            fieldPath: `projects[${projects.length}].repositoryUrl`,
            reason: `Multiple repository URLs matched "${projectName}". Link kept unassociated for review.`,
            candidates: matchedRepos.map((m) => m.url),
            page: entryBlockObjs[0]?.page || 1,
          });
        }
      }

      if (!liveUrl && projectName) {
        const nameTokens = projectName
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 4);
        const matchedLive = liveUrlsPool.filter(
          (lu) => !consumedUrlSet.has(lu.url) && nameTokens.some((tok) => lu.url.toLowerCase().includes(tok))
        );
        if (matchedLive.length === 1) {
          liveUrl = matchedLive[0].url;
          consumedUrlSet.add(matchedLive[0].url);
        }
      }

      const uniqueTechs = [...new Set(technologies)].slice(0, 20);
      const keptBullets = rawBullets.slice(0, 12).map((b) => b.text);
      const overflowBullets = rawBullets.slice(12);

      projects.push({
        id: makeStableId("prj", idx),
        projectName,
        technologies: uniqueTechs,
        startDate,
        endDate,
        repositoryUrl,
        liveUrl,
        bullets: keptBullets,
      });

      const mappedHere = eIds.filter(
        (id) => !overflowBullets.some((ob) => ob.blockIds.includes(id))
      );
      markMapped(mappedHere, `projects[${projects.length - 1}]`);

      if (overflowBullets.length > 0) {
        excessUnmappedBlocks.push({
          id: overflowBullets[0].blockIds[0] || `prj_ovf_${idx}`,
          page: entryBlockObjs[0]?.page || 1,
          text: overflowBullets.map((b) => b.text).join("\n"),
          reason: "Exceeded maximum of 12 bullets per project entry.",
        });
      }
    });
  }

  // 7. Certifications
  const certifications = [];
  const certBlocks = buckets.builtIn.certifications || [];
  const certUrlPool = allUrls.filter(
    (u) => !consumedUrlSet.has(u.url) && u.kind === "certification"
  );
  if (certBlocks.length > 0) {
    const certEntries = segmentSectionEntries(certBlocks, "certifications");
    const consumedCertIds = new Set();
    certEntries.forEach((entry, idx) => {
      const cIds = [];
      for (const line of entry.lines) {
        const bObj = certBlocks.find((b) => b.text === line.text && !consumedCertIds.has(b.id));
        if (bObj) {
          consumedCertIds.add(bObj.id);
          cIds.push(bObj.id);
        }
      }
      if (certifications.length >= 25) {
        excessUnmappedBlocks.push({
          id: cIds[0] || `crt_ovf_${idx}`,
          page: entry.lines[0]?.page || 1,
          text: entry.lines.map((l) => l.text).join("\n"),
          reason: "Exceeded maximum of 25 certification entries.",
        });
        return;
      }

      let certificationName = "";
      let issuer = "";
      let issueDate = "";
      let expirationDate = "";
      let credentialId = "";
      let credentialUrl = "";

      for (const lineObj of entry.lines) {
        let line = stripBulletPrefix(lineObj.text).replace(/\s*\(Verify Credential\)\s*/gi, " ").trim();
        const lineUrls = line.match(URL_FINDER_REGEX) || [];
        if (lineUrls[0] && !credentialUrl) {
          const p = parseAndValidateUrl(lineUrls[0]);
          if (p.valid && !p.isMailto) {
            credentialUrl = p.parsed.toString();
            consumedUrlSet.add(credentialUrl);
          }
          line = line.replace(lineUrls[0], " ").trim();
        }

        const idMatch = line.match(
          /\b(?:credential\s*id|cert(?:ificate)?\s*id|id)\s*[:#\-]\s*([A-Za-z0-9_-]{3,80})/i
        );
        if (idMatch && !credentialId) {
          credentialId = idMatch[1].trim();
          line = line.replace(idMatch[0], " ").trim();
        }

        if (lineObj.rightAlignedText) {
          const rDates = extractRangeOrSingleDates(lineObj.rightAlignedText, {
            allowPresent: false,
            allowExpected: true,
          });
          if (!issueDate && (rDates.startDate || rDates.endDate)) {
            issueDate = rDates.startDate || rDates.endDate;
          }
          if (rDates.startDate && rDates.endDate) expirationDate = rDates.endDate;
          if (line.endsWith(lineObj.rightAlignedText)) {
            line = line.slice(0, line.length - lineObj.rightAlignedText.length).trim();
          }
        }

        const dates = extractRangeOrSingleDates(line, {
          allowPresent: false,
          allowExpected: true,
        });
        if (!issueDate && (dates.startDate || dates.endDate)) {
          issueDate = dates.startDate || dates.endDate;
          if (dates.startDate && dates.endDate) expirationDate = dates.endDate;
          line = dates.remainder;
        }

        const parts = line
          .split(/[|—–·]+|\s-\s/)
          .map((p) => stripTrailingPunct(p))
          .filter(Boolean);
        for (const p of parts) {
          if (!certificationName) certificationName = p;
          else if (!issuer) issuer = p;
        }
      }

      if (!credentialUrl && certUrlPool.length > 0 && certificationName) {
        const toks = certificationName
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 4);
        const matches = certUrlPool.filter(
          (cu) =>
            !consumedUrlSet.has(cu.url) &&
            ((credentialId && cu.url.includes(credentialId)) ||
              toks.some((t) => cu.url.toLowerCase().includes(t)))
        );
        if (matches.length === 1) {
          credentialUrl = matches[0].url;
          consumedUrlSet.add(matches[0].url);
        }
      }

      certifications.push({
        id: makeStableId("crt", idx),
        certificationName,
        issuer,
        issueDate,
        expirationDate,
        credentialId,
        credentialUrl,
      });
      markMapped(cIds, `certifications[${certifications.length - 1}]`);
    });
  }

  // 8. Achievements
  const achievements = [];
  const achBlocks = buckets.builtIn.achievements || [];
  achBlocks.forEach((ab, idx) => {
    if (achievements.length >= 30) {
      excessUnmappedBlocks.push({
        id: ab.id,
        page: ab.page,
        text: ab.text,
        reason: "Exceeded maximum of 30 achievement entries.",
      });
      return;
    }
    const clean = stripBulletPrefix(ab.text);
    if (!clean) return;
    achievements.push({
      id: makeStableId("ach", idx),
      text: clean,
    });
    markMapped([ab.id], `achievements[${achievements.length - 1}]`);
  });

  // 9. Languages (strictly NO invented proficiency!)
  const languages = [];
  const langBlocks = buckets.builtIn.languages || [];
  langBlocks.forEach((lb) => {
    const rawLine = stripBulletPrefix(lb.text);
    const items = rawLine
      .split(/[,;|·]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let mappedAny = false;
    for (const item of items) {
      if (languages.length >= 20) {
        excessUnmappedBlocks.push({
          id: `${lb.id}_ovf`,
          page: lb.page,
          text: item,
          reason: "Exceeded maximum of 20 language entries.",
        });
        continue;
      }
      const parenMatch = item.match(/^([A-Za-z .-]{2,50})\s*\(([^)]{2,40})\)$/);
      const dashMatch = item.match(/^([A-Za-z .-]{2,50})\s*[-–:]\s*([A-Za-z .-]{2,40})$/);
      let name = item;
      let proficiency = "";
      if (parenMatch) {
        name = parenMatch[1].trim();
        proficiency = parenMatch[2].trim();
      } else if (dashMatch && LANGUAGE_PROFICIENCY_KEYWORDS.test(dashMatch[2].trim())) {
        name = dashMatch[1].trim();
        proficiency = dashMatch[2].trim();
      }
      languages.push({
        id: makeStableId("lng", languages.length),
        name,
        proficiency,
      });
      mappedAny = true;
    }
    if (mappedAny) {
      markMapped([lb.id], "languages");
    }
  });

  // 10. Custom Sections (max 5; section #6+ moved cleanly into unmappedBlocks!)
  const customSections = [];
  const customIdRewrite = new Map();

  buckets.custom.forEach((cSec, cIdx) => {
    if (customSections.length >= 5) {
      excessUnmappedBlocks.push({
        id: `custom_overflow_${cIdx}`,
        page: cSec.page,
        text: `${cSec.title}\n${cSec.blocks.map((b) => b.text).join("\n")}`.trim(),
        reason: "Exceeded maximum of 5 custom sections.",
      });
      return;
    }

    const items = [];
    if (cSec.blocks.length > 0) {
      const { bullets, prose } = reconstructSectionBulletsAndProse(cSec.blocks);
      const heading = prose[0]?.text || cSec.title;
      const subheading = prose[1]?.text || "";
      const description = prose
        .slice(2)
        .map((p) => p.text)
        .join("\n");
      items.push({
        id: makeStableId("cit", 0),
        heading,
        subheading,
        dateLabel: "",
        description,
        bullets: bullets.slice(0, 8).map((b) => b.text),
      });
      const overflowBullets = bullets.slice(8);
      const mappedIds = cSec.blocks
        .map((b) => b.id)
        .filter((id) => !overflowBullets.some((ob) => ob.blockIds.includes(id)));
      markMapped(mappedIds, `customSections[${customSections.length}]`);
      if (overflowBullets.length > 0) {
        excessUnmappedBlocks.push({
          id: overflowBullets[0].blockIds[0] || `cst_ovf_${cIdx}`,
          page: cSec.page,
          text: overflowBullets.map((b) => b.text).join("\n"),
          reason: "Exceeded maximum of 8 bullets per custom section item.",
        });
      }
    }

    customSections.push({
      id: cSec.id,
      title: cSec.title,
      items,
    });
    customIdRewrite.set(cSec.id, true);
  });

  // Preserve recovered order + ensure all 8 built-in keys exist once
  const recoveredOrder = [];
  const addedOrder = new Set();
  for (const k of sectionsOrderRecovered) {
    if (
      (BUILT_IN_SECTION_KEYS.includes(k) || customIdRewrite.has(k)) &&
      !addedOrder.has(k)
    ) {
      recoveredOrder.push(k);
      addedOrder.add(k);
    }
  }
  for (const bk of BUILT_IN_SECTION_KEYS) {
    if (!addedOrder.has(bk)) {
      recoveredOrder.push(bk);
      addedOrder.add(bk);
    }
  }

  const sectionMeta = {
    ...createDefaultSectionMeta(),
    order: recoveredOrder,
    hiddenSections: [],
    customTitles: {},
  };

  // Safe default title derived from fullName or uploaded filename without .pdf
  const stemTitle = String(originalFilename || "")
    .replace(/\.pdf$/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  const title = (
    personalInfo.fullName
      ? `${personalInfo.fullName} (Imported)`
      : stemTitle || "Imported Resume"
  ).slice(0, 120);

  const proposedDraft = {
    title,
    templateId: DEFAULT_TEMPLATE_ID,
    personalInfo,
    summary,
    education,
    technicalSkills,
    experience,
    projects,
    certifications,
    achievements,
    languages,
    customSections,
    sectionMeta,
    templateSettings: createDefaultTemplateSettings(),
  };

  // Complete accounting ledger: collect every remaining unmapped block + excess blocks
  const unmappedBlocks = [
    ...blocks
      .filter((b) => blockStatus.get(b.id)?.status === "unmapped")
      .map((b) => ({
        id: b.id,
        page: b.page,
        text: b.text,
        reason: "Could not be mapped unambiguously to a structured resume field.",
      })),
    ...excessUnmappedBlocks,
  ];

  // Unassociated validated links
  const unassociatedLinks = allUrls
    .filter((u) => !consumedUrlSet.has(u.url))
    .map((u) => ({
      url: u.url,
      kind: u.kind,
      label: u.label || u.kind,
    }));

  if (unassociatedLinks.length > 0) {
    ambiguousAssociations.push({
      sectionKey: "projects",
      fieldPath: "unassociatedLinks",
      reason: `${unassociatedLinks.length} extracted URL(s) could not be linked to a specific entry automatically.`,
      candidates: unassociatedLinks.map((u) => u.url),
      page: 1,
    });
  }

  if (multiColumnApplied || uncertainColumnCount > 0) {
    fieldsRequiringReview.push({
      sectionKey: "summary",
      fieldPath: "layout.multiColumn",
      reason:
        "Two-column layout detected; best-effort column reading order applied. Verify section and entry order carefully.",
      sourceExcerpt: "",
      page: 1,
    });
  }

  const missingOptionalFields = [];
  if (!personalInfo.fullName) missingOptionalFields.push("Full Name");
  if (!personalInfo.email) missingOptionalFields.push("Email");
  if (!personalInfo.phone) missingOptionalFields.push("Phone Number");

  // Inspect schema validation without truncating or dropping proposed fields
  const validationIssues = [];
  try {
    buildValidatedCreatePayload(proposedDraft);
  } catch (valErr) {
    validationIssues.push({
      path: "draft",
      message: valErr.message || "Imported content exceeds resume schema constraints.",
    });
  }
  const byteSize = Buffer.byteLength(JSON.stringify(proposedDraft), "utf8");
  if (byteSize > MAX_DOCUMENT_BYTES) {
    validationIssues.push({
      path: "draft",
      message: `Total imported draft size (${byteSize} bytes) exceeds ${MAX_DOCUMENT_BYTES} bytes.`,
    });
  }

  const exportWarnings = detectUnsupportedExportScripts(proposedDraft);

  const mappedCount = [...blockStatus.values()].filter((v) => v.status === "mapped").length;
  const ambiguousCount = [...blockStatus.values()].filter((v) => v.status === "ambiguous").length;

  const extractionStatus =
    unreadablePages.length > 0 || geometryUnverifiedPages.length > 0
      ? "partial"
      : "complete";

  const diagnostics = {
    extractionStatus,
    sourceMetadata: {
      totalPages,
      readablePages: totalPages - unreadablePages.length,
      unreadablePages,
      geometryUnverifiedPages,
      multiColumnApplied,
      linkExtractionAvailable: Boolean(extraction.linkExtractionAvailable),
      sourceIsCareerAiPdf: Boolean(
        extraction.info?.Creator === "CareerAI Resume Builder" ||
          extraction.info?.Producer === "CareerAI"
      ),
    },
    sourceAccounting: {
      totalExtractedBlocks: blocks.length,
      mappedCount,
      ambiguousCount,
      unmappedCount: unmappedBlocks.length,
      excludedNonContentCount: excludedNonContent.length,
      unreadablePagesCount: unreadablePages.length,
    },
    mappedSummary: {
      summary: Boolean(summary.trim()),
      education: education.length,
      technicalSkills: technicalSkills.length,
      experience: experience.length,
      projects: projects.length,
      certifications: certifications.length,
      achievements: achievements.length,
      languages: languages.length,
      customSections: customSections.length,
    },
    fieldsRequiringReview,
    ambiguousAssociations,
    unmappedBlocks,
    unassociatedLinks,
    excludedNonContent,
    missingOptionalFields,
    validationIssues,
    exportWarnings,
  };

  return {
    ok: true,
    proposedDraft,
    diagnostics,
    hasBlockingIssues: validationIssues.length > 0,
  };
};

module.exports = {
  parsePdfToResumeImportPreview,
  reconstructCoordinatePageLines,
  buildSourceBlocksFromExtraction,
  detectUnsupportedExportScripts,
};
