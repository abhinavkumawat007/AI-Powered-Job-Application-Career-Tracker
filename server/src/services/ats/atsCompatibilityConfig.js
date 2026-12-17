/**
 * Centralized, versioned configuration for the Parse Readiness Scoring Engine.
 * Measures resume parseability and structural compatibility only — not candidate
 * qualifications or content quality.
 */

const ENGINE_VERSION = "ats-compatibility-v1.4.1";

/**
 * Internal engineering coverage threshold (75%).
 * Chosen as an internal engineering safeguard — not an external industry standard —
 * to ensure a compatibility score is only emitted when at least 75% of applicable
 * rubric weight could be reliably evaluated.
 */
const MIN_ASSESSMENT_COVERAGE = 75;
const MAX_LAYOUT_SCAN_PAGES = 10;

const STATUS = Object.freeze({
  PASSED: "Passed",
  PARTIALLY_PASSED: "Partially passed",
  FAILED: "Failed",
  UNVERIFIED: "Unverified",
  NOT_APPLICABLE: "Not applicable",
});

const CATEGORY_META = Object.freeze({
  TEXT_EXTRACTION: {
    id: "text_extraction",
    label: "Text Extraction Quality",
    maxWeight: 25,
  },
  SECTION_HEADINGS: {
    id: "section_headings",
    label: "Section Heading Recognition",
    maxWeight: 20,
  },
  READING_ORDER_LAYOUT: {
    id: "reading_order_layout",
    label: "Reading Order and Layout",
    maxWeight: 20,
  },
  CONTACT_EXTRACTION: {
    id: "contact_extraction",
    label: "Contact Information Extraction",
    maxWeight: 15,
  },
  DATE_RECOGNITION: {
    id: "date_recognition",
    label: "Date and Field Recognition",
    maxWeight: 10,
  },
  FILE_STRUCTURE: {
    id: "file_structure",
    label: "File Structure and Compatibility",
    maxWeight: 10,
  },
});

const CRITERIA_WEIGHTS = Object.freeze({
  // Text Extraction Quality (25)
  ext_pdf_readable: 8,
  ext_meaningful_text: 7,
  ext_encoding_integrity: 5,
  ext_word_continuity: 5,

  // Section Heading Recognition (20)
  sec_core_headings: 12,
  sec_heading_isolation: 8,

  // Reading Order and Layout (20)
  lay_column_interleaving: 7,
  lay_extraction_sequence: 5,
  lay_overlapping_text: 4, // Assessed when complete PDF geometry is available; else Unverified
  lay_visual_alignment: 4, // "Text Positioning & Boundary Integrity"; assessed via PDF geometry; else Unverified

  // Contact Information Extraction (15)
  cnt_email: 7,
  cnt_phone: 6,
  cnt_profile_links: 2, // Optional; Not applicable when no profile links exist

  // Date and Field Recognition (10)
  dt_valid_formats: 6,
  dt_field_association: 4,

  // File Structure and Compatibility (10)
  fs_metadata_permissions: 4,
  fs_interactive_layers: 3,
  fs_page_processing: 3,
});

const METHODOLOGY_NOTE =
  "CareerAI uses an internal, deterministic, explainable Parse Readiness rubric focused on PDF text extractability and document structure. There is no universal commercial ATS score.";

const COVERAGE_NOTE =
  "The 75% minimum assessment coverage threshold is an internal engineering safeguard (not an industry standard) combined with mandatory meaningful text extraction.";

module.exports = {
  ENGINE_VERSION,
  MIN_ASSESSMENT_COVERAGE,
  MAX_LAYOUT_SCAN_PAGES,
  STATUS,
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  METHODOLOGY_NOTE,
  COVERAGE_NOTE,
};
