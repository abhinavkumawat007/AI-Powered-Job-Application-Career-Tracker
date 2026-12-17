const {
  ENGINE_VERSION,
  MIN_ASSESSMENT_COVERAGE,
  STATUS,
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  METHODOLOGY_NOTE,
  COVERAGE_NOTE,
} = require("./atsCompatibilityConfig");
const { parseResumeSections } = require("./sectionParserService");
const { extractContactSignals } = require("./contactExtractorService");
const { evaluateDateSignals } = require("./dateRecognitionService");
const { assessReadingOrderAndLayout } = require("./layoutAssessmentService");
const { computeScoreTransparency } = require("../../utils/scoreTransparencyUtils");

const roundTwo = (num) => Math.round(num * 100) / 100;

const createCheck = ({
  id,
  category,
  maxWeight,
  earnedPoints = 0,
  status,
  evidence,
  explanation,
  recommendation = null,
}) => ({
  id,
  category,
  maxWeight,
  earnedPoints: roundTwo(earnedPoints),
  status,
  evidence,
  explanation,
  recommendation,
});

/**
 * Evaluates deterministic ATS structural & parseability compatibility.
 * Does NOT evaluate candidate qualifications or content quality, and does NOT
 * expose raw PII or full resume text in the response.
 */
const evaluateATSCompatibility = (extraction, { now = new Date() } = {}) => {
  const text = String(extraction?.text || "");
  const isReadable = Boolean(extraction?.readable);
  const hasMeaningfulText = Boolean(extraction?.hasMeaningfulText);
  const criticalExtractionPassed = isReadable && hasMeaningfulText;

  const checks = [];
  const informationalWarnings = [];

  // =========================================================================
  // 1. TEXT EXTRACTION QUALITY (25 pts)
  // =========================================================================

  // 1a. ext_pdf_readable (8)
  if (isReadable) {
    checks.push(
      createCheck({
        id: "ext_pdf_readable",
        category: CATEGORY_META.TEXT_EXTRACTION.id,
        maxWeight: CRITERIA_WEIGHTS.ext_pdf_readable,
        earnedPoints: CRITERIA_WEIGHTS.ext_pdf_readable,
        status: STATUS.PASSED,
        evidence: `PDF opened cleanly (${extraction.totalPages || 1} page(s)).`,
        explanation:
          "Document structure was parsed without password blocks or format errors.",
      })
    );
  } else {
    checks.push(
      createCheck({
        id: "ext_pdf_readable",
        category: CATEGORY_META.TEXT_EXTRACTION.id,
        maxWeight: CRITERIA_WEIGHTS.ext_pdf_readable,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: extraction?.errorType || "unreadable_pdf",
        explanation:
          extraction?.errorMessage ||
          "The PDF could not be opened or parsed.",
        recommendation:
          "Export a standard, unencrypted, text-based PDF rather than a password-locked or corrupted file.",
      })
    );
  }

  // 1b. ext_meaningful_text (7)
  if (!isReadable) {
    checks.push(
      createCheck({
        id: "ext_meaningful_text",
        category: CATEGORY_META.TEXT_EXTRACTION.id,
        maxWeight: CRITERIA_WEIGHTS.ext_meaningful_text,
        earnedPoints: 0,
        status: STATUS.UNVERIFIED,
        evidence: "Skipped because PDF could not be opened.",
        explanation:
          "Meaningful text extraction cannot be assessed on an unreadable PDF.",
      })
    );
  } else if (hasMeaningfulText) {
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const isVerySparse = wordCount < 40;
    checks.push(
      createCheck({
        id: "ext_meaningful_text",
        category: CATEGORY_META.TEXT_EXTRACTION.id,
        maxWeight: CRITERIA_WEIGHTS.ext_meaningful_text,
        earnedPoints: isVerySparse
          ? CRITERIA_WEIGHTS.ext_meaningful_text * 0.6
          : CRITERIA_WEIGHTS.ext_meaningful_text,
        status: isVerySparse ? STATUS.PARTIALLY_PASSED : STATUS.PASSED,
        evidence: `Extracted ${wordCount} words across ${extraction.totalPages || 1} page(s).`,
        explanation: isVerySparse
          ? "Text was extracted, though extracted word volume is unusually sparse."
          : "Meaningful selectable text was extracted cleanly without OCR.",
        recommendation: isVerySparse
          ? "Verify that major resume sections are stored as selectable text rather than embedded images."
          : null,
      })
    );
  } else {
    checks.push(
      createCheck({
        id: "ext_meaningful_text",
        category: CATEGORY_META.TEXT_EXTRACTION.id,
        maxWeight: CRITERIA_WEIGHTS.ext_meaningful_text,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence:
          extraction?.status === "image_only"
            ? `${extraction.totalPages || 1} page(s) yielded no selectable text.`
            : "No meaningful text extracted.",
        explanation:
          "No selectable text could be extracted (likely an image-only or scanned PDF; OCR is not supported).",
        recommendation:
          "Re-export your resume as a text-selectable PDF from your word processor instead of a scanned image.",
      })
    );
  }

  // Remaining text-dependent checks only run when meaningful text exists;
  // otherwise mark as Not applicable / Unverified to avoid duplicate deductions.
  let sectionParse = null;
  let contactSignals = null;
  let dateSignals = null;
  let layoutSignals = null;

  if (!criticalExtractionPassed) {
    const skipReason = isReadable
      ? "Skipped because no meaningful selectable text was extracted."
      : "Skipped because PDF structure could not be parsed.";

    const skippedSpecs = [
      ["ext_encoding_integrity", CATEGORY_META.TEXT_EXTRACTION.id],
      ["ext_word_continuity", CATEGORY_META.TEXT_EXTRACTION.id],
      ["sec_core_headings", CATEGORY_META.SECTION_HEADINGS.id],
      ["sec_heading_isolation", CATEGORY_META.SECTION_HEADINGS.id],
      ["lay_column_interleaving", CATEGORY_META.READING_ORDER_LAYOUT.id],
      ["lay_extraction_sequence", CATEGORY_META.READING_ORDER_LAYOUT.id],
      ["lay_overlapping_text", CATEGORY_META.READING_ORDER_LAYOUT.id],
      ["lay_visual_alignment", CATEGORY_META.READING_ORDER_LAYOUT.id],
      ["cnt_email", CATEGORY_META.CONTACT_EXTRACTION.id],
      ["cnt_phone", CATEGORY_META.CONTACT_EXTRACTION.id],
      ["cnt_profile_links", CATEGORY_META.CONTACT_EXTRACTION.id],
      ["dt_valid_formats", CATEGORY_META.DATE_RECOGNITION.id],
      ["dt_field_association", CATEGORY_META.DATE_RECOGNITION.id],
    ];

    for (const [id, category] of skippedSpecs) {
      checks.push(
        createCheck({
          id,
          category,
          maxWeight: CRITERIA_WEIGHTS[id],
          earnedPoints: 0,
          status: STATUS.UNVERIFIED,
          evidence: skipReason,
          explanation: skipReason,
        })
      );
    }
  } else {
    // 1c. ext_encoding_integrity (5)
    const replacementCount = (text.match(/\ufffd/g) || []).length;
    const controlCount = (text.match(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g) || []).length;
    const brokenCharRatio = (replacementCount + controlCount) / Math.max(text.length, 1);

    if (replacementCount === 0 && controlCount === 0) {
      checks.push(
        createCheck({
          id: "ext_encoding_integrity",
          category: CATEGORY_META.TEXT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.ext_encoding_integrity,
          earnedPoints: CRITERIA_WEIGHTS.ext_encoding_integrity,
          status: STATUS.PASSED,
          evidence: "0 Unicode replacement or control artifacts detected.",
          explanation: "Character encoding extracted cleanly without garbled glyphs.",
        })
      );
    } else if (brokenCharRatio < 0.02 && replacementCount <= 3) {
      checks.push(
        createCheck({
          id: "ext_encoding_integrity",
          category: CATEGORY_META.TEXT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.ext_encoding_integrity,
          earnedPoints: CRITERIA_WEIGHTS.ext_encoding_integrity * 0.5,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `${replacementCount} replacement character(s) and ${controlCount} control character(s) found.`,
          explanation: "Minor character encoding artifacts were detected in extracted text.",
          recommendation:
            "Use standard Unicode fonts (e.g., Calibri, Arial, Helvetica, Inter) to avoid font-encoding glyphs.",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "ext_encoding_integrity",
          category: CATEGORY_META.TEXT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.ext_encoding_integrity,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: `${replacementCount} replacement character(s) and ${controlCount} control character(s) found.`,
          explanation:
            "Significant character encoding corruption detected; ATS parsers may misread key terms.",
          recommendation:
            "Re-export your PDF with standard embedded Unicode fonts.",
        })
      );
    }

    // 1d. ext_word_continuity (5)
    // Detect kerning-split words like "S o f t w a r e" or "J a v a"
    const fragmentedSequences =
      text.match(/(?:^|\s)(?:[A-Za-z]\s){3,}[A-Za-z](?=\s|$)/g) || [];
    const tokens = text.split(/\s+/).filter(Boolean);
    const singleLetterTokens = tokens.filter((t) => /^[A-Za-z]$/.test(t));
    const singleLetterRatio = singleLetterTokens.length / Math.max(tokens.length, 1);

    if (fragmentedSequences.length === 0 && singleLetterRatio < 0.08) {
      checks.push(
        createCheck({
          id: "ext_word_continuity",
          category: CATEGORY_META.TEXT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.ext_word_continuity,
          earnedPoints: CRITERIA_WEIGHTS.ext_word_continuity,
          status: STATUS.PASSED,
          evidence: "Words extracted contiguously without kerning-split tokens.",
          explanation: "No letter-by-letter word fragmentation was observed.",
        })
      );
    } else if (fragmentedSequences.length <= 2 && singleLetterRatio < 0.18) {
      checks.push(
        createCheck({
          id: "ext_word_continuity",
          category: CATEGORY_META.TEXT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.ext_word_continuity,
          earnedPoints: CRITERIA_WEIGHTS.ext_word_continuity * 0.5,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `${fragmentedSequences.length} fragmented character sequence(s) detected.`,
          explanation:
            "Some spaced-out character runs were detected, which can impair keyword matching.",
          recommendation:
            "Avoid wide letter-spacing (tracking) on headings or body text in your PDF export.",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "ext_word_continuity",
          category: CATEGORY_META.TEXT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.ext_word_continuity,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: `${fragmentedSequences.length} fragmented word sequences (${Math.round(singleLetterRatio * 100)}% single-letter tokens).`,
          explanation:
            "Severe word fragmentation detected due to PDF glyph spacing or custom rendering.",
          recommendation:
            "Export directly from Google Docs, Word, or a standard LaTeX template without custom character tracking.",
        })
      );
    }

    // =======================================================================
    // 2. SECTION HEADING RECOGNITION (20 pts)
    // =======================================================================
    sectionParse = parseResumeSections(text);
    const SUPPLEMENTAL_OPTIONAL_SECTIONS = new Set([
      "languages",
      "volunteer",
      "coursework",
      "training",
    ]);
    const coreRecognizedSections = sectionParse.foundSections.filter(
      (s) => !SUPPLEMENTAL_OPTIONAL_SECTIONS.has(s)
    );
    const recognizedCount = coreRecognizedSections.length;
    const unrecognizedCount = sectionParse.unrecognizedHeadings.length;

    // 2a. sec_core_headings (12) — Evaluate recognizable headings rather than fixed count,
    // distinguishing unrecognized headings from absent optional sections.
    if (recognizedCount >= 2 && unrecognizedCount === 0) {
      checks.push(
        createCheck({
          id: "sec_core_headings",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_core_headings,
          earnedPoints: CRITERIA_WEIGHTS.sec_core_headings,
          status: STATUS.PASSED,
          evidence: `Recognized ${recognizedCount} standard section heading(s): ${sectionParse.foundSections.join(", ")}.`,
          explanation:
            "Present resume sections use standard ATS-recognizable headings (missing optional sections are not penalized).",
        })
      );
    } else if (recognizedCount >= 2 && unrecognizedCount > 0) {
      const ratio = recognizedCount / (recognizedCount + unrecognizedCount);
      const earned = Math.max(
        CRITERIA_WEIGHTS.sec_core_headings * 0.5,
        CRITERIA_WEIGHTS.sec_core_headings * ratio
      );
      checks.push(
        createCheck({
          id: "sec_core_headings",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_core_headings,
          earnedPoints: earned,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `Recognized ${recognizedCount} heading(s) (${sectionParse.foundSections.join(", ")}); ${unrecognizedCount} nonstandard heading candidate(s) (${sectionParse.unrecognizedHeadings.slice(0, 3).join(", ")}).`,
          explanation:
            "Most sections were recognized, though one or more nonstandard headings may not map cleanly in ATS parsers.",
          recommendation:
            "Use conventional headings such as Summary, Skills, Education, Experience, and Projects for any custom section titles.",
        })
      );
    } else if (recognizedCount === 1) {
      checks.push(
        createCheck({
          id: "sec_core_headings",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_core_headings,
          earnedPoints: CRITERIA_WEIGHTS.sec_core_headings * 0.4,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `Only 1 recognizable heading (${sectionParse.foundSections[0]}); ${unrecognizedCount} unrecognized heading(s).`,
          explanation:
            "Very few standard section headings were recognized in the extracted text.",
          recommendation:
            "Organize resume content under clear standard headings (e.g., Education, Technical Skills, Projects, Experience).",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "sec_core_headings",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_core_headings,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence:
            unrecognizedCount > 0
              ? `0 standard headings recognized; found nonstandard heading(s): ${sectionParse.unrecognizedHeadings.slice(0, 3).join(", ")}.`
              : "No recognizable section headings detected.",
          explanation:
            "Standard resume section headings could not be identified, which limits automated section parsing.",
          recommendation:
            "Add clear standalone section headings such as Summary, Education, Skills, Projects, or Experience.",
        })
      );
    }

    // 2b. sec_heading_isolation (8)
    const inlineCount = sectionParse.inlineHeadings.length;
    const tabHeadingCount = sectionParse.tabInterleavedHeadings.length;

    if (recognizedCount === 0) {
      checks.push(
        createCheck({
          id: "sec_heading_isolation",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_heading_isolation,
          earnedPoints: 0,
          status: STATUS.NOT_APPLICABLE,
          evidence: "No standard section headings detected to assess line isolation.",
          explanation:
            "Excluded from denominator because heading recognition failed; avoids duplicate deduction.",
        })
      );
    } else if (inlineCount === 0 && tabHeadingCount === 0) {
      checks.push(
        createCheck({
          id: "sec_heading_isolation",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_heading_isolation,
          earnedPoints: CRITERIA_WEIGHTS.sec_heading_isolation,
          status: STATUS.PASSED,
          evidence: "All recognized headings appear on isolated standalone lines.",
          explanation:
            "Section headings are cleanly separated from body text and adjacent columns.",
        })
      );
    } else if (inlineCount + tabHeadingCount <= 2) {
      checks.push(
        createCheck({
          id: "sec_heading_isolation",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_heading_isolation,
          earnedPoints: CRITERIA_WEIGHTS.sec_heading_isolation * 0.5,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `${inlineCount} inline heading(s) and ${tabHeadingCount} tab-interleaved heading(s) detected.`,
          explanation:
            "Some headings appear inline with body content or alongside another column.",
          recommendation:
            "Place each section heading on its own dedicated line above its content.",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "sec_heading_isolation",
          category: CATEGORY_META.SECTION_HEADINGS.id,
          maxWeight: CRITERIA_WEIGHTS.sec_heading_isolation,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: `${inlineCount} inline heading(s) and ${tabHeadingCount} tab-interleaved heading(s) detected.`,
          explanation:
            "Multiple headings are merged with body text or column separators.",
          recommendation:
            "Avoid placing section headings inside tables or multi-column sidebars.",
        })
      );
    }

    // =======================================================================
    // 3. READING ORDER AND LAYOUT (20 pts)
    // =======================================================================
    layoutSignals = assessReadingOrderAndLayout({ extraction, sectionParse });

    // 3a. lay_column_interleaving (7) — Only deduct when extraction disruption is observed
    if (!layoutSignals.hasDisruptedColumns) {
      const riskNote = layoutSignals.hasColumnSignals
        ? `Potential multi-column/table signals observed (${layoutSignals.tablesDetectedCount} table(s), ${layoutSignals.tabLineCount} tab-separated line(s)), but reading order extracted cleanly.`
        : "Single-stream extraction without multi-column interleaving.";

      if (layoutSignals.hasColumnSignals) {
        informationalWarnings.push(
          "Table or tab-separated layout detected; text extracted cleanly here, though simpler single-column formatting lowers parser variance across ATS vendors."
        );
      }

      checks.push(
        createCheck({
          id: "lay_column_interleaving",
          category: CATEGORY_META.READING_ORDER_LAYOUT.id,
          maxWeight: CRITERIA_WEIGHTS.lay_column_interleaving,
          earnedPoints: CRITERIA_WEIGHTS.lay_column_interleaving,
          status: STATUS.PASSED,
          evidence: riskNote,
          explanation:
            "No disrupted cross-column text interleaving was detected in the extracted stream.",
        })
      );
    } else if (
      layoutSignals.tabInterleavedHeadingsCount <= 1 &&
      layoutSignals.disruptedTabLines <= 3
    ) {
      checks.push(
        createCheck({
          id: "lay_column_interleaving",
          category: CATEGORY_META.READING_ORDER_LAYOUT.id,
          maxWeight: CRITERIA_WEIGHTS.lay_column_interleaving,
          earnedPoints: CRITERIA_WEIGHTS.lay_column_interleaving * 0.5,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `${layoutSignals.tabInterleavedHeadingsCount} interleaved heading line(s) and ${layoutSignals.disruptedTabLines} spliced multi-column prose line(s).`,
          explanation:
            "Partial multi-column interleaving disrupted extraction order across columns.",
          recommendation:
            "Use a linear single-column layout so multi-column prose does not merge on the same line.",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "lay_column_interleaving",
          category: CATEGORY_META.READING_ORDER_LAYOUT.id,
          maxWeight: CRITERIA_WEIGHTS.lay_column_interleaving,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: `${layoutSignals.tabInterleavedHeadingsCount} interleaved heading line(s) and ${layoutSignals.disruptedTabLines} spliced multi-column lines.`,
          explanation:
            "Multi-column or table layout caused significant cross-column text interleaving.",
          recommendation:
            "Convert side-by-side columns and layout tables into a single-column reading order.",
        })
      );
    }

    // 3b. lay_extraction_sequence (5) — Does NOT require contact info to be first
    if (
      layoutSignals.emptyMiddlePages === 0 &&
      layoutSignals.totalLines >= 5 &&
      layoutSignals.shortFragmentRatio < 0.25
    ) {
      checks.push(
        createCheck({
          id: "lay_extraction_sequence",
          category: CATEGORY_META.READING_ORDER_LAYOUT.id,
          maxWeight: CRITERIA_WEIGHTS.lay_extraction_sequence,
          earnedPoints: CRITERIA_WEIGHTS.lay_extraction_sequence,
          status: STATUS.PASSED,
          evidence: `${layoutSignals.totalLines} coherent lines extracted across ${extraction.totalPages || 1} page(s).`,
          explanation:
            "Extracted text preserves coherent line-by-line flow without page-level gaps.",
        })
      );
    } else if (layoutSignals.emptyMiddlePages === 0 && layoutSignals.totalLines >= 3) {
      checks.push(
        createCheck({
          id: "lay_extraction_sequence",
          category: CATEGORY_META.READING_ORDER_LAYOUT.id,
          maxWeight: CRITERIA_WEIGHTS.lay_extraction_sequence,
          earnedPoints: CRITERIA_WEIGHTS.lay_extraction_sequence * 0.5,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `${layoutSignals.totalLines} lines (${Math.round(layoutSignals.shortFragmentRatio * 100)}% ultra-short lines).`,
          explanation:
            "Line extraction sequence shows minor vertical fragmentation.",
          recommendation:
            "Ensure paragraphs and bullet points flow cleanly without narrow text boxes.",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "lay_extraction_sequence",
          category: CATEGORY_META.READING_ORDER_LAYOUT.id,
          maxWeight: CRITERIA_WEIGHTS.lay_extraction_sequence,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: `Empty pages: ${layoutSignals.emptyMiddlePages}; total lines: ${layoutSignals.totalLines}.`,
          explanation:
            "Page or line extraction sequence appears disrupted or overly fragmented.",
          recommendation:
            "Remove blank spacer pages and nested text boxes before exporting to PDF.",
        })
      );
    }

    // 3c & 3d: Explicitly Unverified parser coordinate checks (0 credit, excluded from assessable weight)
    checks.push(
      createCheck({
        id: "lay_overlapping_text",
        category: CATEGORY_META.READING_ORDER_LAYOUT.id,
        maxWeight: CRITERIA_WEIGHTS.lay_overlapping_text,
        earnedPoints: 0,
        status: STATUS.UNVERIFIED,
        evidence: "Parser (pdf-parse v2.4.5) does not expose per-glyph bounding boxes.",
        explanation:
          "Visual text overlap cannot be verified without PDF coordinate geometry.",
      })
    );

    checks.push(
      createCheck({
        id: "lay_visual_alignment",
        category: CATEGORY_META.READING_ORDER_LAYOUT.id,
        maxWeight: CRITERIA_WEIGHTS.lay_visual_alignment,
        earnedPoints: 0,
        status: STATUS.UNVERIFIED,
        evidence: "Parser (pdf-parse v2.4.5) does not expose font sizes, margins, or (x, y) coordinates.",
        explanation:
          "Visual margins, font consistency, and exact coordinate alignment cannot be verified.",
      })
    );

    // =======================================================================
    // 4. CONTACT INFORMATION EXTRACTION (15 pts)
    // =======================================================================
    contactSignals = extractContactSignals({
      resumeText: text,
      headerLines: sectionParse.sectionBlocks.header || [],
      pdfLinks: extraction.links || [],
      linkExtractionAvailable:
        extraction.linkExtractionAvailable !== undefined
          ? extraction.linkExtractionAvailable
          : null,
    });

    // 4a. cnt_email (7)
    checks.push(
      createCheck({
        id: "cnt_email",
        category: CATEGORY_META.CONTACT_EXTRACTION.id,
        maxWeight: CRITERIA_WEIGHTS.cnt_email,
        earnedPoints: contactSignals.hasEmail ? CRITERIA_WEIGHTS.cnt_email : 0,
        status: contactSignals.hasEmail ? STATUS.PASSED : STATUS.FAILED,
        evidence: contactSignals.hasEmail
          ? `Verified ${contactSignals.emailCount} valid email address(es) (redacted for privacy).`
          : "No parseable email address detected.",
        explanation: contactSignals.hasEmail
          ? "Standard email syntax was extracted cleanly."
          : "No standard email address was found in text or PDF mailto annotations.",
        recommendation: contactSignals.hasEmail
          ? null
          : "Include a selectable text email address in your contact section.",
      })
    );

    // 4b. cnt_phone (6)
    checks.push(
      createCheck({
        id: "cnt_phone",
        category: CATEGORY_META.CONTACT_EXTRACTION.id,
        maxWeight: CRITERIA_WEIGHTS.cnt_phone,
        earnedPoints: contactSignals.hasPhone ? CRITERIA_WEIGHTS.cnt_phone : 0,
        status: contactSignals.hasPhone ? STATUS.PASSED : STATUS.FAILED,
        evidence: contactSignals.hasPhone
          ? `Verified ${contactSignals.phoneCount} phone number(s) (${contactSignals.phoneTypes.join(", ")}; redacted for privacy).`
          : contactSignals.rejectedNumericCount > 0
            ? `No valid phone number detected (${contactSignals.rejectedNumericCount} non-phone numeric token(s) ignored).`
            : "No parseable phone number detected.",
        explanation: contactSignals.hasPhone
          ? "Phone number extracted via valid international/formatted pattern or contact-header context."
          : "No valid phone number was recognized; registration IDs, dates, and metrics are excluded.",
        recommendation: contactSignals.hasPhone
          ? null
          : "Add a clearly formatted or labeled phone number (e.g., +91 98765 43210 or Phone: 9876543210).",
      })
    );

    // 4c. cnt_profile_links (2) — Optional; syntactic URL check only (never outbound HTTP)
    // Annotation-only links receive full credit when recovered; plain-text visibility is reported separately.
    const linkFacts = contactSignals.structuredFacts || {};
    const visibilityNote =
      linkFacts.annotationOnlyLinkCount > 0 && linkFacts.plainTextLinkCount === 0
        ? "Recovered from PDF hyperlink annotations only (not visible as plain-text URLs)."
        : linkFacts.annotationOnlyLinkCount > 0
          ? `${linkFacts.plainTextLinkCount} plain-text + ${linkFacts.annotationOnlyLinkCount} annotation-only URL(s).`
          : `${linkFacts.plainTextLinkCount || contactSignals.profileLinkCount} plain-text URL(s).`;

    if (contactSignals.profileLinkCount > 0 && !contactSignals.hasMalformedUrl) {
      checks.push(
        createCheck({
          id: "cnt_profile_links",
          category: CATEGORY_META.CONTACT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.cnt_profile_links,
          earnedPoints: CRITERIA_WEIGHTS.cnt_profile_links,
          status: STATUS.PASSED,
          evidence: `Detected ${contactSignals.profileLinkCount} syntactically valid profile/repository/certification link(s). ${visibilityNote}`,
          explanation:
            "Hyperlink syntax is valid across plain text and embedded PDF annotations (destination HTTP reachability is not tested).",
        })
      );
    } else if (contactSignals.profileLinkCount > 0 && contactSignals.hasMalformedUrl) {
      checks.push(
        createCheck({
          id: "cnt_profile_links",
          category: CATEGORY_META.CONTACT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.cnt_profile_links,
          earnedPoints: CRITERIA_WEIGHTS.cnt_profile_links * 0.5,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `Detected ${contactSignals.profileLinkCount} valid URL(s) alongside malformed URL syntax. ${visibilityNote}`,
          explanation:
            "Some links are syntactically valid, while another URL appears truncated or malformed.",
          recommendation:
            "Ensure all LinkedIn, GitHub, and portfolio URLs include complete domain and path text.",
        })
      );
    } else if (contactSignals.hasMalformedUrl) {
      checks.push(
        createCheck({
          id: "cnt_profile_links",
          category: CATEGORY_META.CONTACT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.cnt_profile_links,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: "Malformed or incomplete profile URL syntax detected.",
          explanation:
            "A profile or portfolio URL appears truncated and cannot be parsed cleanly.",
          recommendation:
            "Include complete URLs (e.g., https://linkedin.com/in/username).",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "cnt_profile_links",
          category: CATEGORY_META.CONTACT_EXTRACTION.id,
          maxWeight: CRITERIA_WEIGHTS.cnt_profile_links,
          earnedPoints: 0,
          status: STATUS.NOT_APPLICABLE,
          evidence:
            linkFacts.linkExtractionStatus === "unavailable"
              ? "No plain-text URLs found; PDF annotation extraction unavailable."
              : "No LinkedIn, GitHub, repository, certification, or portfolio URLs provided.",
          explanation:
            "Professional profile links are optional and excluded when absent.",
        })
      );
    }

    // =======================================================================
    // 5. DATE AND FIELD RECOGNITION (10 pts)
    // =======================================================================
    dateSignals = evaluateDateSignals({
      resumeText: text,
      sectionBlocks: sectionParse.sectionBlocks,
      foundSections: sectionParse.foundSections,
      now,
    });

    if (dateSignals.consistencyWarnings.length > 0) {
      informationalWarnings.push(...dateSignals.consistencyWarnings);
    }

    // 5a. dt_valid_formats (6) — Parseability separate from chronological consistency
    if (dateSignals.recognizedCount > 0 && dateSignals.malformedCount === 0) {
      checks.push(
        createCheck({
          id: "dt_valid_formats",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_valid_formats,
          earnedPoints: CRITERIA_WEIGHTS.dt_valid_formats,
          status: STATUS.PASSED,
          evidence: `Parsed ${dateSignals.recognizedCount} date/range expression(s) (${dateSignals.expectedGraduationCount} expected future, ${dateSignals.presentIndicatorCount} current/present).`,
          explanation:
            dateSignals.consistencyWarnings.length > 0
              ? "Dates are syntactically parseable (note: a chronological order warning was logged separately)."
              : "Resume dates use clear, ATS-parseable formats including any expected graduation or Present indicators.",
        })
      );
    } else if (dateSignals.recognizedCount > 0 && dateSignals.malformedCount > 0) {
      checks.push(
        createCheck({
          id: "dt_valid_formats",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_valid_formats,
          earnedPoints: CRITERIA_WEIGHTS.dt_valid_formats * 0.5,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `Parsed ${dateSignals.recognizedCount} valid date(s), but ${dateSignals.malformedCount} malformed date fragment(s) detected.`,
          explanation:
            "Most dates were parsed cleanly, while one or more date tokens appear malformed.",
          recommendation:
            "Format all dates consistently (e.g., Jan 2024 - Present or 05/2023 - 08/2024).",
        })
      );
    } else if (dateSignals.malformedCount > 0) {
      checks.push(
        createCheck({
          id: "dt_valid_formats",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_valid_formats,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: `0 valid dates parsed; ${dateSignals.malformedCount} malformed fragment(s) found.`,
          explanation:
            "Date values could not be parsed cleanly from the resume text.",
          recommendation:
            "Use standard Month YYYY or MM/YYYY formats for education, experience, and certifications.",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "dt_valid_formats",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_valid_formats,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: "No recognizable date expressions detected.",
          explanation:
            "No standard education, experience, project, or certification dates were parsed.",
          recommendation:
            "Include clear Month YYYY or YYYY dates alongside Education, Experience, and Projects.",
        })
      );
    }

    // 5b. dt_field_association (4)
    if (dateSignals.presentDatedSections.length === 0) {
      checks.push(
        createCheck({
          id: "dt_field_association",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_field_association,
          earnedPoints: 0,
          status: STATUS.NOT_APPLICABLE,
          evidence: "No dated sections (Education, Experience, Projects, Certifications) present to check field pairing.",
          explanation:
            "Excluded from denominator when no dated section headings exist (avoids duplicate section-heading deduction).",
        })
      );
    } else if (dateSignals.recognizedCount === 0) {
      checks.push(
        createCheck({
          id: "dt_field_association",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_field_association,
          earnedPoints: 0,
          status: STATUS.NOT_APPLICABLE,
          evidence: "No parsed dates available to test section association.",
          explanation:
            "Excluded from denominator because date format recognition already reported 0 parsed dates (avoids duplicate deduction).",
        })
      );
    } else if (
      dateSignals.sectionsWithDatesCount === dateSignals.presentDatedSections.length
    ) {
      checks.push(
        createCheck({
          id: "dt_field_association",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_field_association,
          earnedPoints: CRITERIA_WEIGHTS.dt_field_association,
          status: STATUS.PASSED,
          evidence: `Dates associated with ${dateSignals.sectionsWithDatesCount}/${dateSignals.presentDatedSections.length} present dated section(s).`,
          explanation:
            "Parsed dates align cleanly with their respective resume sections.",
        })
      );
    } else if (dateSignals.sectionsWithDatesCount > 0) {
      const ratio =
        dateSignals.sectionsWithDatesCount /
        dateSignals.presentDatedSections.length;
      checks.push(
        createCheck({
          id: "dt_field_association",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_field_association,
          earnedPoints: CRITERIA_WEIGHTS.dt_field_association * ratio,
          status: STATUS.PARTIALLY_PASSED,
          evidence: `Dates found in ${dateSignals.sectionsWithDatesCount}/${dateSignals.presentDatedSections.length} present dated section(s).`,
          explanation:
            "Some dated sections contain parseable dates while others omit them.",
          recommendation:
            "Add consistent dates to all Education, Experience, and Certification entries.",
        })
      );
    } else {
      checks.push(
        createCheck({
          id: "dt_field_association",
          category: CATEGORY_META.DATE_RECOGNITION.id,
          maxWeight: CRITERIA_WEIGHTS.dt_field_association,
          earnedPoints: 0,
          status: STATUS.FAILED,
          evidence: `Dates detected in text, but 0/${dateSignals.presentDatedSections.length} dated section(s) paired with dates.`,
          explanation:
            "Dates were not associated with recognized Education/Experience/Project/Certification blocks.",
          recommendation:
            "Place dates directly alongside each degree, role, or project entry.",
        })
      );
    }
  }

  // =========================================================================
  // 6. FILE STRUCTURE AND COMPATIBILITY (10 pts)
  // =========================================================================
  const info = extraction?.info || {};
  const isEncryptedFlag = Boolean(info.EncryptFilterName);
  const hasInteractiveForms = Boolean(
    info.IsAcroFormPresent || info.IsXFAPresent
  );

  // 6a. fs_metadata_permissions (4)
  if (!isReadable) {
    checks.push(
      createCheck({
        id: "fs_metadata_permissions",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_metadata_permissions,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence:
          extraction?.status === "password_protected"
            ? "PDF requires a password to decrypt."
            : "PDF metadata unavailable due to parse failure.",
        explanation:
          extraction?.status === "password_protected"
            ? "Password-protected PDFs cannot be parsed by automated ATS systems."
            : "File metadata could not be read.",
        recommendation:
          "Remove password protection and save as an unlocked standard PDF.",
      })
    );
  } else {
    if (isEncryptedFlag) {
      informationalWarnings.push(
        `PDF uses an encryption filter (${info.EncryptFilterName}), though content extraction succeeded without a user password.`
      );
    }
    checks.push(
      createCheck({
        id: "fs_metadata_permissions",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_metadata_permissions,
        earnedPoints: CRITERIA_WEIGHTS.fs_metadata_permissions,
        status: STATUS.PASSED,
        evidence: `PDF v${info.PDFFormatVersion || "1.x"} metadata parsed cleanly${isEncryptedFlag ? " (readable encrypted container)" : ""}.`,
        explanation:
          "Document metadata and content permissions allowed successful text extraction.",
      })
    );
  }

  // 6b. fs_interactive_layers (3) — Treat AcroForm/XFA presence as compatibility risk unless text inaccessible
  if (!isReadable) {
    checks.push(
      createCheck({
        id: "fs_interactive_layers",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_interactive_layers,
        earnedPoints: 0,
        status: STATUS.UNVERIFIED,
        evidence: "Skipped because PDF could not be opened.",
        explanation: "Cannot inspect AcroForm/XFA flags on an unreadable PDF.",
      })
    );
  } else if (!hasInteractiveForms) {
    checks.push(
      createCheck({
        id: "fs_interactive_layers",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_interactive_layers,
        earnedPoints: CRITERIA_WEIGHTS.fs_interactive_layers,
        status: STATUS.PASSED,
        evidence: "No AcroForm or XFA interactive form layers detected.",
        explanation:
          "Static text stream avoids form-field compatibility issues in ATS parsers.",
      })
    );
  } else if (hasMeaningfulText) {
    informationalWarnings.push(
      "PDF contains AcroForm/XFA interactive form metadata; text was still extracted, though flattening forms lowers ATS risk."
    );
    checks.push(
      createCheck({
        id: "fs_interactive_layers",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_interactive_layers,
        earnedPoints: CRITERIA_WEIGHTS.fs_interactive_layers * 0.5,
        status: STATUS.PARTIALLY_PASSED,
        evidence: "AcroForm/XFA form flags detected, though text remained extractable.",
        explanation:
          "Interactive form layers pose a compatibility risk on stricter ATS parsers.",
        recommendation:
          "Flatten or re-print the PDF so all text lives in standard static content streams.",
      })
    );
  } else {
    checks.push(
      createCheck({
        id: "fs_interactive_layers",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_interactive_layers,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: "AcroForm/XFA layers present and no static text was extracted.",
        explanation:
          "Interactive form layers appear to block static text extraction.",
        recommendation:
          "Export a flattened static PDF instead of an interactive PDF form.",
      })
    );
  }

  // 6c. fs_page_processing (3) — Page-level processing without penalizing >3 pages or nonstandard dimensions
  const totalPages = Number(extraction?.totalPages || 0);
  const extractedPagesCount = Array.isArray(extraction?.pages)
    ? extraction.pages.length
    : 0;
  const pageInfos = Array.isArray(extraction?.pageInfos)
    ? extraction.pageInfos
    : [];

  if (totalPages > 3) {
    informationalWarnings.push(
      `Document has ${totalPages} pages (informational only; no page-count penalty applied).`
    );
  }

  if (pageInfos.length > 1) {
    const firstDim = `${Math.round(pageInfos[0]?.width || 0)}x${Math.round(pageInfos[0]?.height || 0)}`;
    const mixedDimensions = pageInfos.some(
      (p) => `${Math.round(p?.width || 0)}x${Math.round(p?.height || 0)}` !== firstDim
    );
    if (mixedDimensions) {
      informationalWarnings.push(
        "Mixed page dimensions detected across pages (informational only; no dimension penalty applied)."
      );
    }
  }

  if (!isReadable || totalPages === 0) {
    checks.push(
      createCheck({
        id: "fs_page_processing",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_page_processing,
        earnedPoints: 0,
        status: STATUS.FAILED,
        evidence: "0 pages could be processed.",
        explanation: "Page-level PDF processing failed.",
        recommendation: "Verify the PDF file has valid pages and is not empty.",
      })
    );
  } else if (extractedPagesCount === totalPages) {
    checks.push(
      createCheck({
        id: "fs_page_processing",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_page_processing,
        earnedPoints: CRITERIA_WEIGHTS.fs_page_processing,
        status: STATUS.PASSED,
        evidence: `Processed ${extractedPagesCount}/${totalPages} page(s) cleanly.`,
        explanation:
          "All PDF pages were processed successfully with valid page structure.",
      })
    );
  } else {
    const ratio = extractedPagesCount / Math.max(totalPages, 1);
    checks.push(
      createCheck({
        id: "fs_page_processing",
        category: CATEGORY_META.FILE_STRUCTURE.id,
        maxWeight: CRITERIA_WEIGHTS.fs_page_processing,
        earnedPoints: CRITERIA_WEIGHTS.fs_page_processing * ratio,
        status: STATUS.PARTIALLY_PASSED,
        evidence: `Processed ${extractedPagesCount}/${totalPages} page(s).`,
        explanation: "Only a subset of PDF pages completed text extraction.",
        recommendation: "Re-export all pages into a clean PDF document.",
      })
    );
  }

  return aggregateCompatibilityChecks({
    checks,
    criticalExtractionPassed,
    extraction,
    informationalWarnings,
    linkSummary: contactSignals?.structuredFacts || null,
  });
};

const aggregateCompatibilityChecks = ({
  checks,
  criticalExtractionPassed,
  extraction = {},
  informationalWarnings = [],
  linkSummary = null,
  minCoverageThreshold = MIN_ASSESSMENT_COVERAGE,
}) => {
  const breakdown = {};
  for (const meta of Object.values(CATEGORY_META)) {
    breakdown[meta.id] = {
      category: meta.id,
      label: meta.label,
      maxWeight: meta.maxWeight,
      applicableWeight: 0,
      assessableWeight: 0,
      earnedPoints: 0,
      normalizedScore: null,
    };
  }

  let rawApplicable = 0;
  let rawAssessable = 0;
  let rawEarned = 0;

  for (const check of checks) {
    const cat = breakdown[check.category];
    if (!cat) continue;

    if (check.status !== STATUS.NOT_APPLICABLE) {
      rawApplicable += Number(check.maxWeight || 0);
      cat.applicableWeight = roundTwo(cat.applicableWeight + check.maxWeight);
    }

    if (
      check.status === STATUS.PASSED ||
      check.status === STATUS.PARTIALLY_PASSED ||
      check.status === STATUS.FAILED
    ) {
      rawAssessable += Number(check.maxWeight || 0);
      rawEarned += Number(check.earnedPoints || 0);
      cat.assessableWeight = roundTwo(cat.assessableWeight + check.maxWeight);
      cat.earnedPoints = roundTwo(cat.earnedPoints + check.earnedPoints);
    }
  }

  for (const cat of Object.values(breakdown)) {
    cat.normalizedScore =
      cat.assessableWeight > 0
        ? Math.min(
            100,
            Math.max(0, Math.round((cat.earnedPoints / cat.assessableWeight) * 100))
          )
        : null;
  }

  const totalApplicableWeight = roundTwo(rawApplicable);
  const assessableApplicableWeight = roundTwo(rawAssessable);
  const rawEarnedPoints = roundTwo(rawEarned);

  const unavailableStatus =
    extraction?.status === "password_protected" ||
    extraction?.status === "corrupted" ||
    extraction?.status === "empty" ||
    extraction?.status === "image_only"
      ? "unreadable"
      : "insufficient_evidence";

  const transparency = computeScoreTransparency({
    earnedPoints: rawEarned,
    applicableWeight: rawApplicable,
    assessableWeight: rawAssessable,
    gatePassed: Boolean(criticalExtractionPassed),
    unavailableStatus,
    minCoverageThreshold,
  });

  const rawCoverage = transparency.rawCoverage;
  const assessmentCoverage = transparency.assessmentCoverage;
  const score = transparency.score;
  const assessmentStatus = transparency.assessmentStatus;

  const verifiedProperties = checks
    .filter((c) => c.status === STATUS.PASSED)
    .map((c) => `${c.id}: ${c.evidence}`);

  const unverifiedProperties = [
    ...checks
      .filter((c) => c.status === STATUS.UNVERIFIED)
      .map((c) => `${c.id}: ${c.evidence}`),
    "Destination URL reachability (HTTP checks are intentionally not performed)",
  ];

  const recommendations = [
    ...new Set(checks.map((c) => c.recommendation).filter(Boolean)),
  ];

  return {
    version: ENGINE_VERSION,
    scoreType: "ATS Compatibility Score",
    displayName: "Parse Readiness (Beta)",
    isBetaHeuristic: transparency.isBetaHeuristic,
    heuristicDisclosure: transparency.heuristicDisclosure,
    methodologyNote: METHODOLOGY_NOTE,
    coverageNote: COVERAGE_NOTE,
    score,
    scoreRange: transparency.scoreRange,
    assessmentStatus,
    assessmentCoverage,
    rawCoverage,
    minCoverageThreshold,
    criticalExtractionPassed,
    totals: {
      maxPossibleWeight: 100,
      totalApplicableWeight,
      assessableApplicableWeight,
      rawEarnedPoints,
      confirmedEarnedPoints: transparency.totals.confirmedEarnedPoints,
      unverifiedWeight: transparency.totals.unverifiedWeight,
    },
    breakdown,
    checks,
    verifiedProperties,
    unverifiedProperties,
    informationalWarnings: [...new Set(informationalWarnings)],
    recommendations,
    linkSummary,
  };
};

module.exports = {
  evaluateATSCompatibility,
  aggregateCompatibilityChecks,
};
