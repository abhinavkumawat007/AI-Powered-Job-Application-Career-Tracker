const { SECTION_HEADING_PATTERNS } = require("./sectionParserService");

const MAX_OVERLAP_COMPARISONS = 80000;
const SUPERSCRIPT_CHAR_REGEX = /^[²³¹⁰⁴⁵⁶⁷⁸⁹±≤≥×÷√∑∏∞°*†‡§\d]+$/;

const medianOf = (nums = []) => {
  if (!nums.length) return 10;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
};

const isHeadingText = (text) => {
  const clean = String(text || "").replace(/[:\-–—|]+$/, "").trim();
  if (!clean || clean.length > 50 || /[.!?]$/.test(clean)) return false;
  return Object.values(SECTION_HEADING_PATTERNS).some((pat) => pat.test(clean));
};

const isShortMetadataOrDate = (text) => {
  const clean = String(text || "").trim();
  if (!clean) return false;
  if (
    /^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:19|20)\d{2}|present|current|expected|cgpa|gpa|percentage|page\s+\d)/i.test(
      clean
    )
  ) {
    return true;
  }
  return clean.length <= 28;
};

/**
 * Reconstructs baseline lines on a single page, merging superscripts/subscripts onto
 * their host line and detecting wide horizontal cell gaps (e.g. right-aligned dates,
 * two-column bands, or row-major table cells).
 */
const groupPageItemsIntoLines = (page) => {
  const rawItems = Array.isArray(page?.items) ? page.items : [];
  if (rawItems.length === 0) return [];

  const medianFont = medianOf(
    rawItems.map((it) => Number(it.fontSize || 10)).filter((n) => n > 0)
  );
  const yTol = Math.max(2.5, 0.35 * medianFont);

  const primary = [];
  const smallSupSub = [];
  for (const it of rawItems) {
    if (!it.str || !it.str.trim()) continue;
    if (it.fontSize <= 0.78 * medianFont) {
      smallSupSub.push({ ...it });
    } else {
      primary.push({ ...it });
    }
  }

  // Group primary items by baseline Y
  const sortedPrimary = [...primary].sort(
    (a, b) => a.baselineY - b.baselineY || a.x - b.x
  );
  const lineClusters = [];

  for (const it of sortedPrimary) {
    let target = null;
    for (let i = lineClusters.length - 1; i >= 0; i--) {
      const c = lineClusters[i];
      if (Math.abs(it.baselineY - c.baselineY) <= yTol) {
        target = c;
        break;
      }
      if (it.baselineY - c.baselineY > yTol * 2) break;
    }
    if (!target) {
      lineClusters.push({
        page: page.pageNumber,
        baselineY: it.baselineY,
        yTop: it.yTop,
        yBottom: it.yBottom,
        fontSize: it.fontSize,
        items: [it],
      });
    } else {
      target.items.push(it);
      target.yTop = Math.min(target.yTop, it.yTop);
      target.yBottom = Math.max(target.yBottom, it.yBottom);
      target.fontSize = Math.max(target.fontSize, it.fontSize);
    }
  }

  // Attach legitimate superscripts/subscripts to overlapping host lines if nearby horizontally
  const unattachedSmall = [];
  for (const sItem of smallSupSub) {
    const sCenterY = (sItem.yTop + sItem.yBottom) / 2;
    let bestLine = null;
    let bestDist = Infinity;

    for (const c of lineClusters) {
      const bandTop = c.yTop - 0.45 * c.fontSize;
      const bandBottom = c.yBottom + 0.45 * c.fontSize;
      if (sCenterY >= bandTop && sCenterY <= bandBottom) {
        const lineXMin = Math.min(...c.items.map((x) => x.x));
        const lineXMax = Math.max(...c.items.map((x) => x.xEnd));
        const horizGap =
          sItem.x > lineXMax
            ? sItem.x - lineXMax
            : sItem.xEnd < lineXMin
            ? lineXMin - sItem.xEnd
            : 0;
        if (horizGap <= c.fontSize * 1.8) {
          const dy = Math.abs(sCenterY - (c.yTop + c.yBottom) / 2);
          if (dy < bestDist) {
            bestDist = dy;
            bestLine = c;
          }
        }
      }
    }
    if (bestLine) {
      bestLine.items.push({ ...sItem, isSuperscriptOrSubscript: true });
    } else {
      unattachedSmall.push(sItem);
    }
  }

  // Any remaining small items (e.g., footnotes / tiny metadata lines) form their own baseline lines
  if (unattachedSmall.length > 0) {
    const sortedSmall = [...unattachedSmall].sort(
      (a, b) => a.baselineY - b.baselineY || a.x - b.x
    );
    const smallTol = Math.max(2.0, 0.35 * medianFont * 0.75);
    for (const it of sortedSmall) {
      let target = null;
      for (let i = lineClusters.length - 1; i >= 0; i--) {
        if (Math.abs(it.baselineY - lineClusters[i].baselineY) <= smallTol) {
          target = lineClusters[i];
          break;
        }
      }
      if (!target) {
        lineClusters.push({
          page: page.pageNumber,
          baselineY: it.baselineY,
          yTop: it.yTop,
          yBottom: it.yBottom,
          fontSize: it.fontSize,
          items: [it],
        });
      } else {
        target.items.push(it);
      }
    }
  }

  lineClusters.sort((a, b) => a.baselineY - b.baselineY);

  return lineClusters.map((c) => {
    const ordered = [...c.items].sort((a, b) => a.x - b.x);
    const gapThreshold = Math.max(18, 2.5 * c.fontSize);

    const cells = [];
    let currentCellItems = [ordered[0]];
    let wideGapMax = 0;

    for (let i = 1; i < ordered.length; i++) {
      const prev = ordered[i - 1];
      const curr = ordered[i];
      const dx = curr.x - prev.xEnd;
      if (dx >= gapThreshold) {
        cells.push(currentCellItems);
        currentCellItems = [curr];
        wideGapMax = Math.max(wideGapMax, dx);
      } else {
        currentCellItems.push(curr);
      }
    }
    cells.push(currentCellItems);

    const joinItems = (arr) => {
      let out = "";
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        const part = it.str.trim();
        if (!part) continue;
        if (i === 0) {
          out = part;
        } else {
          const gap = it.x - arr[i - 1].xEnd;
          if (gap > Math.max(1.2, 0.16 * Math.min(it.fontSize, arr[i - 1].fontSize)) && !out.endsWith(" ")) {
            out += " " + part;
          } else {
            out += part;
          }
        }
      }
      return out.trim();
    };

    const cellObjs = cells
      .map((arr) => ({
        text: joinItems(arr),
        xMin: Math.min(...arr.map((a) => a.x)),
        xMax: Math.max(...arr.map((a) => a.xEnd)),
        minStreamIdx: Math.min(...arr.map((a) => a.streamIndex)),
        maxStreamIdx: Math.max(...arr.map((a) => a.streamIndex)),
        items: arr,
      }))
      .filter((cell) => cell.text);

    const xMin = cellObjs.length ? Math.min(...cellObjs.map((x) => x.xMin)) : 0;
    const xMax = cellObjs.length ? Math.max(...cellObjs.map((x) => x.xMax)) : 0;
    const rightCell =
      cellObjs.length === 2 && isShortMetadataOrDate(cellObjs[1].text)
        ? cellObjs[1]
        : null;

    return {
      page: c.page,
      pageHeight: page.height,
      pageWidth: page.width,
      baselineY: c.baselineY,
      yTop: c.yTop,
      yBottom: c.yBottom,
      fontSize: c.fontSize,
      xMin,
      xMax,
      text: cellObjs.map((x) => x.text).join(" "),
      cells: cellObjs,
      hasWideGap: cellObjs.length >= 2,
      rightAlignedText: rightCell ? rightCell.text : null,
      rightAlignedX: rightCell ? rightCell.xMin : null,
      hasRightAlignedPair: Boolean(rightCell),
      minStreamIdx: Math.min(...ordered.map((it) => it.streamIndex)),
      maxStreamIdx: Math.max(...ordered.map((it) => it.streamIndex)),
      items: ordered,
      isRunningHeaderFooter: false,
    };
  });
};

/**
 * Tags repeated running header/footer bands and page numbers on multi-page PDFs
 * so margin decorations do not break reading order or section boundaries.
 */
const markRunningHeadersAndFooters = (allLines, totalPages) => {
  if (!Array.isArray(allLines) || allLines.length === 0) return;

  const marginNormCounts = new Map();
  for (const l of allLines) {
    const isTopBand = l.pageHeight > 0 && l.yTop < 0.08 * l.pageHeight;
    const isBottomBand = l.pageHeight > 0 && l.yBottom > 0.92 * l.pageHeight;
    if (!isTopBand && !isBottomBand) continue;

    const clean = l.text.trim();
    if (/^(?:page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+|\d{1,2})$/i.test(clean)) {
      l.isRunningHeaderFooter = true;
      continue;
    }

    if (totalPages >= 2 && clean.length <= 70) {
      const sig = clean.toLowerCase().replace(/\d+/g, "#");
      const entry = marginNormCounts.get(sig) || new Set();
      entry.add(l.page);
      marginNormCounts.set(sig, entry);
    }
  }

  for (const l of allLines) {
    if (l.isRunningHeaderFooter) continue;
    const isTopBand = l.pageHeight > 0 && l.yTop < 0.08 * l.pageHeight;
    const isBottomBand = l.pageHeight > 0 && l.yBottom > 0.92 * l.pageHeight;
    if (!isTopBand && !isBottomBand) continue;
    const sig = l.text.trim().toLowerCase().replace(/\d+/g, "#");
    if ((marginNormCounts.get(sig)?.size || 0) >= 2) {
      l.isRunningHeaderFooter = true;
    }
  }
};

/**
 * Detects geometric word fragmentation where single-letter runs on the same baseline
 * are separated by abnormally wide tracking gaps (e.g. "S o f t w a r e").
 */
const detectCoordinateFragmentedWords = (lines = []) => {
  let fragmentedLineCount = 0;
  for (const line of lines) {
    if (line.isRunningHeaderFooter) continue;
    for (const cell of line.cells || []) {
      const items = cell.items || [];
      let singleCharRun = 0;
      let hasRunOnLine = false;
      for (let i = 0; i < items.length; i++) {
        const s = items[i].str.trim();
        const isSingleAlpha = s.length === 1 && /[A-Za-z]/.test(s);
        if (!isSingleAlpha) {
          singleCharRun = 0;
          continue;
        }
        if (singleCharRun === 0) {
          singleCharRun = 1;
        } else {
          const prev = items[i - 1];
          const gap = items[i].x - prev.xEnd;
          const minGap = 0.25 * Math.min(items[i].fontSize, prev.fontSize);
          const maxGap = 2.2 * Math.min(items[i].fontSize, prev.fontSize);
          if (gap > minGap && gap < maxGap) {
            singleCharRun += 1;
            if (singleCharRun >= 4) {
              hasRunOnLine = true;
              break;
            }
          } else {
            singleCharRun = 1;
          }
        }
      }
      if (hasRunOnLine) {
        fragmentedLineCount += 1;
        break;
      }
    }
  }
  return fragmentedLineCount;
};

/**
 * Evaluates coordinate-backed reading order across single-column, multi-column,
 * sidebar, table, and mixed layouts.
 * Does NOT equate per-column monotonicity with valid overall reading order, and
 * does NOT penalize alternating bands/columns without concrete extraction disruption.
 */
const analyzeCoordinateReadingOrder = ({ pages = [], lines = [] }) => {
  const bodyLines = lines.filter((l) => !l.isRunningHeaderFooter);
  let hasMultiColumnGeometry = false;
  let tableLikeRows = 0;
  let rightAlignedDateLines = 0;
  let interleavedHeadingLines = 0;
  let interleavedProseLines = 0;
  let midSentenceColumnSwitches = 0;
  let nonColumnYInversions = 0;
  const reconstructedLines = [];

  for (const page of pages) {
    const pLines = bodyLines.filter((l) => l.page === page.pageNumber);
    if (pLines.length === 0) continue;

    // Count right-aligned metadata lines (e.g. Title on left, Date on right)
    for (const l of pLines) {
      if (l.hasRightAlignedPair) rightAlignedDateLines += 1;
    }

    // Identify multi-cell prose rows vs legitimate tables vs right-aligned metadata rows
    // Only count same-baseline items as stream-spliced when they sit close in streamIndex (not clean col1 -> col2 separation)
    const multiCellProseRows = [];
    for (const l of pLines) {
      if (l.cells.length < 2) continue;
      if (l.hasRightAlignedPair) continue;

      const isStreamAdjacentCells = l.cells.some(
        (c, idx) =>
          idx > 0 && Math.abs(c.minStreamIdx - l.cells[idx - 1].maxStreamIdx) <= 2
      );

      if (isStreamAdjacentCells) {
        const headingsInRow = l.cells.filter((c) => isHeadingText(c.text));
        if (headingsInRow.length >= 2) {
          interleavedHeadingLines += 1;
        } else if (
          headingsInRow.length === 1 &&
          l.cells.some((c) => !isHeadingText(c.text) && c.text.length > 28)
        ) {
          // Heading spliced with distant prose on same baseline (not a table cell label)
          interleavedHeadingLines += 1;
        }
      }

      const longProseCells = l.cells.filter(
        (c) => c.text.length > 32 && !isShortMetadataOrDate(c.text)
      );
      if (longProseCells.length >= 2 && isStreamAdjacentCells) {
        multiCellProseRows.push(l);
      } else if (l.cells.length >= 2) {
        tableLikeRows += 1;
      }
    }

    // Check if the page has distinct narrow left/right vertical bands (sidebar or 2-column)
    const contentWidth = Math.max(200, (page.width || 612) - 60);
    const midX = (page.width || 612) * 0.48;
    const leftOnly = pLines.filter((l) => !l.hasWideGap && l.xMax < midX + 25);
    const rightOnly = pLines.filter((l) => !l.hasWideGap && l.xMin > midX - 25);

    if (leftOnly.length >= 3 && rightOnly.length >= 3) {
      hasMultiColumnGeometry = true;
    }

    // Detect stream-order ping-pong across multi-cell prose rows vs contiguous column reads
    for (const l of multiCellProseRows) {
      // If two long prose cells sit side by side AND stream order alternates across items or breaks mid-sentence
      const c0 = l.cells[0];
      const c1 = l.cells[1];
      const c0Incomplete = !/[.!?]$/.test(c0.text) && !isHeadingText(c0.text);
      const c1Incomplete = !/[.!?]$/.test(c1.text) && !isHeadingText(c1.text);
      if (c0Incomplete || c1Incomplete) {
        interleavedProseLines += 1;
      }
    }

    // Detect stream-order column switches that interrupt an active sentence across distant columns
    const streamSorted = [...pLines]
      .flatMap((l) =>
        l.cells.map((c) => ({
          ...c,
          baselineY: l.baselineY,
          fontSize: l.fontSize,
          lineHasRightPair: l.hasRightAlignedPair,
        }))
      )
      .sort((a, b) => a.minStreamIdx - b.minStreamIdx);

    if (hasMultiColumnGeometry) {
      let prevCol = null;
      let prevText = "";
      let columnSwitches = 0;
      for (const seg of streamSorted) {
        if (seg.lineHasRightPair) continue;
        // Full-width spanning block resets column tracking cleanly
        if (seg.xMax - seg.xMin > contentWidth * 0.62) {
          prevCol = "full";
          prevText = seg.text;
          continue;
        }
        const col = seg.xMin > midX - 20 ? "right" : "left";
        if (
          prevCol &&
          prevCol !== "full" &&
          col !== prevCol &&
          prevText &&
          !/[.!?:]$/.test(prevText) &&
          !isHeadingText(prevText) &&
          !isHeadingText(seg.text)
        ) {
          midSentenceColumnSwitches += 1;
        }
        if (prevCol && prevCol !== "full" && col !== prevCol) {
          columnSwitches += 1;
        }
        prevCol = col;
        prevText = seg.text;
      }
      if (columnSwitches >= 6 && midSentenceColumnSwitches >= 2) {
        interleavedProseLines = Math.max(interleavedProseLines, midSentenceColumnSwitches);
      }
    } else {
      // Single-column stream check: detect non-table vertical jumps backward
      let prevY = -Infinity;
      let prevFont = 10;
      for (const l of pLines) {
        if (l.baselineY < prevY - Math.max(22, 2.5 * prevFont)) {
          nonColumnYInversions += 1;
        }
        prevY = Math.max(prevY, l.baselineY);
        prevFont = l.fontSize || 10;
      }
    }

    // Produce reconstructed column-aware reading order separately (preserved alongside original stream)
    if (hasMultiColumnGeometry && interleavedProseLines === 0 && interleavedHeadingLines === 0) {
      const fullWidth = [];
      const leftLines = [];
      const rightLines = [];
      for (const l of pLines) {
        if (l.hasRightAlignedPair || l.xMax - l.xMin > contentWidth * 0.62) {
          fullWidth.push(l);
        } else if (l.xMin >= midX - 20) {
          rightLines.push(l);
        } else {
          leftLines.push(l);
        }
      }
      reconstructedLines.push(...fullWidth, ...leftLines, ...rightLines);
    } else {
      reconstructedLines.push(...pLines);
    }
  }

  return {
    hasMultiColumnGeometry,
    tableLikeRows,
    rightAlignedDateLines,
    interleavedHeadingLines,
    interleavedProseLines,
    midSentenceColumnSwitches,
    nonColumnYInversions,
    reconstructedLines,
  };
};

/**
 * Bounded sweep-line bounding-box collision check across all pages.
 * Excludes whitespace, micro-kerning (adjacent stream items on same baseline),
 * legitimate superscripts/subscripts/math, and identical faux-bold overlays.
 * Tests adjacent stream items when they genuinely collide (>= 25% min box area).
 */
const assessTextOverlap = (geometry) => {
  if (!geometry || !geometry.available) {
    return {
      status: "unverified",
      reason: geometry?.exceededScanLimit
        ? `Scanned ${geometry.scannedPagesCount}/${geometry.totalPages} pages (limit ${geometry.scanLimit}); document-wide overlap remains Unverified.`
        : geometry?.hasComplexTransforms
        ? "Complex rotated, vertical, or skewed text transforms prevent reliable axis-aligned overlap analysis."
        : geometry?.itemLimitExceeded
        ? "Document text item count exceeded safe geometry cap; overlap analysis marked Unverified."
        : "Parser coordinate geometry unavailable for text overlap verification.",
      collisionPairsCount: 0,
      collisionRatio: 0,
      totalItemsChecked: 0,
      comparisonsPerformed: 0,
    };
  }

  let comparisons = 0;
  let totalItems = 0;
  let collisionPairsCount = 0;
  const collidingItemKeys = new Set();

  for (const page of geometry.pages) {
    const items = (page.items || []).filter(
      (it) => it.str && it.str.trim() && it.width > 0 && it.height > 0 && !it.isComplexTransform
    );
    totalItems += items.length;
    const sorted = [...items].sort((a, b) => a.yTop - b.yTop || a.x - b.x);
    const active = [];

    for (let i = 0; i < sorted.length; i++) {
      const curr = sorted[i];

      // Prune items whose bottom edge lies above curr's top (+2.5pt overlap minimum)
      for (let j = active.length - 1; j >= 0; j--) {
        if (active[j].yBottom <= curr.yTop + 2.5) {
          active.splice(j, 1);
        }
      }

      for (let j = 0; j < active.length; j++) {
        comparisons += 1;
        if (comparisons > MAX_OVERLAP_COMPARISONS) {
          return {
            status: "unverified",
            reason: `Overlap comparison cap (${MAX_OVERLAP_COMPARISONS}) exceeded; marked Unverified.`,
            collisionPairsCount: 0,
            collisionRatio: 0,
            totalItemsChecked: totalItems,
            comparisonsPerformed: comparisons,
          };
        }

        const other = active[j];
        const xOverlap = Math.min(curr.xEnd, other.xEnd) - Math.max(curr.x, other.x);
        const yOverlap = Math.min(curr.yBottom, other.yBottom) - Math.max(curr.yTop, other.yTop);
        if (xOverlap <= 2.5 || yOverlap <= 2.5) continue;

        const minW = Math.min(curr.width, other.width);
        const minArea = Math.min(curr.width * curr.height, other.width * other.height);
        if (minArea <= 0) continue;
        const overlapArea = xOverlap * yOverlap;
        const areaRatio = overlapArea / minArea;

        // Exemption 1: adjacent kerning edge touch on same baseline (small horizontal touch only)
        const streamDist = Math.abs(curr.streamIndex - other.streamIndex);
        const sameBaseline = Math.abs(curr.baselineY - other.baselineY) <= 1.5;
        if (
          streamDist === 1 &&
          sameBaseline &&
          xOverlap <= Math.min(2.2, 0.22 * minW) &&
          areaRatio < 0.25
        ) {
          continue;
        }

        // Exemption 2: legitimate superscript, subscript, or mathematical symbol typography
        const maxFont = Math.max(curr.fontSize, other.fontSize);
        const minFont = Math.min(curr.fontSize, other.fontSize);
        const baselineShift = Math.abs(curr.baselineY - other.baselineY);
        const isSmallShifted =
          minFont <= 0.78 * maxFont && baselineShift >= 0.16 * maxFont;
        const hasSuperChar =
          SUPERSCRIPT_CHAR_REGEX.test(curr.str.trim()) ||
          SUPERSCRIPT_CHAR_REGEX.test(other.str.trim());
        if (isSmallShifted || (hasSuperChar && baselineShift >= 0.12 * maxFont)) {
          continue;
        }

        // Exemption 3: faux-bold duplicate rendering (identical text at nearly identical coordinates)
        if (
          curr.str.trim() === other.str.trim() &&
          Math.abs(curr.x - other.x) <= 1.5 &&
          Math.abs(curr.baselineY - other.baselineY) <= 1.5
        ) {
          continue;
        }

        if (areaRatio >= 0.25) {
          collisionPairsCount += 1;
          collidingItemKeys.add(`${page.pageNumber}:${curr.streamIndex}`);
          collidingItemKeys.add(`${page.pageNumber}:${other.streamIndex}`);
        }
      }

      active.push(curr);
    }
  }

  const collisionRatio =
    totalItems > 0 ? collidingItemKeys.size / totalItems : 0;

  let status = "passed";
  if (collisionPairsCount >= 3 || collisionRatio >= 0.02) {
    status = "failed";
  } else if (collisionPairsCount >= 1) {
    status = "partial";
  }

  return {
    status,
    collisionPairsCount,
    collisionItemCount: collidingItemKeys.size,
    collisionRatio,
    totalItemsChecked: totalItems,
    comparisonsPerformed: comparisons,
  };
};

/**
 * Assesses Text Positioning and Boundary Integrity (`lay_visual_alignment`).
 * Never penalizes font variety, unequal margins, indentation, right-aligned dates,
 * or clean multi-column layouts. Evaluates only boundary overflow risk and
 * chaotic non-column reading-order reversals.
 */
const assessPositioningAndBoundaryIntegrity = (geometry, readingOrder) => {
  if (!geometry || !geometry.available) {
    return {
      status: "unverified",
      reason: geometry?.exceededScanLimit
        ? `Scanned ${geometry.scannedPagesCount}/${geometry.totalPages} pages (limit ${geometry.scanLimit}); document-wide boundary integrity remains Unverified.`
        : geometry?.hasComplexTransforms
        ? "Rotated, vertical, or skewed text geometries prevent reliable boundary assessment."
        : "Parser coordinate geometry unavailable for text positioning verification.",
      outOfBoundsCount: 0,
      outOfBoundsRatio: 0,
      nonColumnYInversions: 0,
    };
  }

  let totalItems = 0;
  let outOfBoundsCount = 0;

  for (const page of geometry.pages) {
    const pw = Number(page.width || 612);
    const ph = Number(page.height || 792);
    for (const it of page.items || []) {
      if (!it.str || !it.str.trim()) continue;
      totalItems += 1;
      // Materially beyond page crop/media box (> 6pt margin tolerance)
      if (it.x < -6 || it.xEnd > pw + 6 || it.yTop < -6 || it.baselineY > ph + 6) {
        outOfBoundsCount += 1;
      }
    }
  }

  const outOfBoundsRatio = totalItems > 0 ? outOfBoundsCount / totalItems : 0;
  const inversions = Number(readingOrder?.nonColumnYInversions || 0);

  let status = "passed";
  if (outOfBoundsCount >= 4 || outOfBoundsRatio >= 0.03 || inversions >= 3) {
    status = "failed";
  } else if (outOfBoundsCount >= 1 || inversions >= 1) {
    status = "partial";
  }

  return {
    status,
    outOfBoundsCount,
    outOfBoundsRatio,
    nonColumnYInversions: inversions,
    totalItemsChecked: totalItems,
  };
};

/**
 * Evaluates reading order and layout compatibility from coordinate geometry when available,
 * falling back cleanly to tab/table heuristics for text-only inputs.
 */
const assessReadingOrderAndLayout = ({ extraction, sectionParse }) => {
  const lines = sectionParse?.rawLines || [];
  const tabInterleavedHeadings = sectionParse?.tabInterleavedHeadings || [];
  const tablesDetectedCount = Number(extraction?.tablesDetectedCount || 0);

  const tabLines = lines.filter((l) => l.includes("\t"));
  let disruptedTabLines = 0;
  for (const line of tabLines) {
    const cells = line.split(/\t+/).map((c) => c.trim()).filter(Boolean);
    if (cells.length >= 2) {
      const secondCellIsDateOrShortMeta = isShortMetadataOrDate(cells[1]);
      if (cells[0].length > 35 && cells[1].length > 35 && !secondCellIsDateOrShortMeta) {
        disruptedTabLines += 1;
      }
    }
  }

  // Coordinate-backed geometry evaluation (if PDF pages were parsed with item boxes)
  const geom = extraction?.geometry;
  let coordinateLines = [];
  let coordinateReadingOrder = null;
  let coordinateFragmentedLineCount = 0;
  let overlapAssessment = {
    status: "unverified",
    reason: "Parser coordinate geometry unavailable for text overlap verification.",
    collisionPairsCount: 0,
    collisionRatio: 0,
  };
  let positioningAssessment = {
    status: "unverified",
    reason: "Parser coordinate geometry unavailable for text positioning verification.",
    outOfBoundsCount: 0,
    outOfBoundsRatio: 0,
    nonColumnYInversions: 0,
  };

  if (geom && Array.isArray(geom.pages) && geom.pages.length > 0) {
    for (const page of geom.pages) {
      coordinateLines.push(...groupPageItemsIntoLines(page));
    }
    markRunningHeadersAndFooters(coordinateLines, extraction?.totalPages || geom.pages.length);
    coordinateFragmentedLineCount = detectCoordinateFragmentedWords(coordinateLines);
    coordinateReadingOrder = analyzeCoordinateReadingOrder({
      pages: geom.pages,
      lines: coordinateLines,
    });
    overlapAssessment = assessTextOverlap(geom);
    positioningAssessment = assessPositioningAndBoundaryIntegrity(
      geom,
      coordinateReadingOrder
    );
  }

  const hasColumnSignals =
    tabLines.length > 0 ||
    tablesDetectedCount > 0 ||
    Boolean(coordinateReadingOrder?.hasMultiColumnGeometry);

  const interleavedHeadingCount = Math.max(
    tabInterleavedHeadings.length,
    coordinateReadingOrder?.interleavedHeadingLines || 0
  );
  const interleavedProseCount = Math.max(
    disruptedTabLines,
    coordinateReadingOrder?.interleavedProseLines || 0
  );

  const hasDisruptedColumns =
    interleavedHeadingCount > 0 || interleavedProseCount >= 2;

  const totalLines = lines.length;
  const veryShortFragmentLines = lines.filter(
    (l) => l.length > 0 && l.length <= 2 && !/^[•\-*]$/.test(l)
  ).length;
  const shortFragmentRatio =
    totalLines > 0 ? veryShortFragmentLines / totalLines : 0;

  // Distinguish genuinely blank pages from image-only / unreadable middle pages
  const pageTypes = Array.isArray(extraction?.pageTypes) ? extraction.pageTypes : [];
  const pages = Array.isArray(extraction?.pages) ? extraction.pages : [];
  const imageOnlyMiddlePages =
    pageTypes.length > 1
      ? pageTypes.filter((p) => p.contentType === "image_only" || p.contentType === "vector_outlined").length
      : 0;
  const blankMiddlePages =
    pageTypes.length > 1
      ? pageTypes.filter((p) => p.contentType === "blank").length
      : pages.length > 1
      ? pages.filter((p) => String(p || "").trim().length === 0).length
      : 0;

  return {
    hasColumnSignals,
    tablesDetectedCount,
    tabLineCount: tabLines.length,
    tabInterleavedHeadingsCount: interleavedHeadingCount,
    disruptedTabLines: interleavedProseCount,
    hasDisruptedColumns,
    shortFragmentRatio,
    emptyMiddlePages: imageOnlyMiddlePages,
    blankMiddlePages,
    totalLines,
    coordinateLines,
    coordinateReadingOrder,
    coordinateFragmentedLineCount,
    overlapAssessment,
    positioningAssessment,
    geometryCoverage: geom ? geom.coverage : 0,
    geometryAvailable: Boolean(geom?.available),
  };
};

module.exports = {
  assessReadingOrderAndLayout,
  groupPageItemsIntoLines,
  markRunningHeadersAndFooters,
  analyzeCoordinateReadingOrder,
  assessTextOverlap,
  assessPositioningAndBoundaryIntegrity,
  detectCoordinateFragmentedWords,
  MAX_OVERLAP_COMPARISONS,
};
