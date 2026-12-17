/**
 * Evaluates reading order and layout compatibility from parser evidence.
 *
 * Tabs, vector tables, and multi-column layouts are treated as potential risk
 * indicators — points are deducted ONLY when there is concrete evidence of
 * extraction disruption (e.g., interleaved headings or spliced fragments).
 *
 * Properties that require raw glyph bounding boxes or font metrics are marked
 * Unverified with 0 automatic credit.
 */
const assessReadingOrderAndLayout = ({
  extraction,
  sectionParse,
}) => {
  const lines = sectionParse?.rawLines || [];
  const tabInterleavedHeadings = sectionParse?.tabInterleavedHeadings || [];
  const tablesDetectedCount = Number(extraction?.tablesDetectedCount || 0);

  const tabLines = lines.filter((l) => l.includes("\t"));
  const hasColumnSignals = tabLines.length > 0 || tablesDetectedCount > 0;

  // Detect actual extraction disruption across columns/tables:
  // 1) Two headings or heading + body spliced on the same line via tab
  // 2) High ratio of lines containing multi-cell tab breaks with mismatched prose fragments
  let disruptedTabLines = 0;
  for (const line of tabLines) {
    const cells = line
      .split(/\t+/)
      .map((c) => c.trim())
      .filter(Boolean);
    if (cells.length >= 2) {
      // Short aligned key-value or date-right-aligned pairs (e.g. "B.Tech CS \t 2021 - 2025")
      // are normal single-column ATS layout — NOT disrupted reading order!
      const secondCellIsDateOrShortMeta =
        /^(?:(?:19|20)\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|present|cgpa|gpa|\d+(\.\d+)?)/i.test(
          cells[1]
        ) || cells[1].length <= 24;

      const looksLikeMultiColumnProseSplice =
        cells[0].length > 35 && cells[1].length > 35 && !secondCellIsDateOrShortMeta;

      if (looksLikeMultiColumnProseSplice) {
        disruptedTabLines += 1;
      }
    }
  }

  const hasDisruptedColumns =
    tabInterleavedHeadings.length > 0 || disruptedTabLines >= 2;

  // Coherent extraction sequence check:
  // Does NOT assume contact info must precede all other sections; evaluates
  // whether extracted lines form coherent readable blocks without vertical/order scrambling.
  const totalLines = lines.length;
  const veryShortFragmentLines = lines.filter(
    (l) => l.length > 0 && l.length <= 2 && !/^[•\-*]$/.test(l)
  ).length;
  const shortFragmentRatio =
    totalLines > 0 ? veryShortFragmentLines / totalLines : 0;

  // Check page-level extraction continuity
  const pages = Array.isArray(extraction?.pages) ? extraction.pages : [];
  const emptyMiddlePages =
    pages.length > 1
      ? pages.filter((p) => String(p || "").trim().length === 0).length
      : 0;

  return {
    hasColumnSignals,
    tablesDetectedCount,
    tabLineCount: tabLines.length,
    tabInterleavedHeadingsCount: tabInterleavedHeadings.length,
    disruptedTabLines,
    hasDisruptedColumns,
    shortFragmentRatio,
    emptyMiddlePages,
    totalLines,
  };
};

module.exports = {
  assessReadingOrderAndLayout,
};
