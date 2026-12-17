const { PDFParse } = require("pdf-parse");

const MAX_TABLE_SCAN_PAGES = 5;
const MAX_LAYOUT_SCAN_PAGES = 10;
const MAX_TEXT_ITEMS_PER_PAGE = 6000;
const MAX_TOTAL_TEXT_ITEMS = 30000;

// Verified pdfjs-dist v5.4.296 OPS numeric codes for page content-type inspection
const PDFJS_OPS = Object.freeze({
  PAINT_IMAGE_XOBJECT: 85,
  PAINT_INLINE_IMAGE_XOBJECT: 86,
  PAINT_IMAGE_MASK_XOBJECT: 83,
  CONSTRUCT_PATH: 91,
  STROKE: 20,
  FILL: 22,
  EO_FILL: 23,
});

/**
 * Multiplies two 6-element PDF 2D affine matrices: [a, b, c, d, e, f].
 */
const transformMatrix = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];

/**
 * Extracts bounded per-page coordinate text items and page-level content types
 * using the already-loaded PDFParse document instance (zero duplicate PDF parsing).
 */
const extractPdfGeometryAndPageTypes = async ({
  parser,
  totalPages,
  pageTexts,
}) => {
  const geomStart = Date.now();
  const scanPagesCount = Math.min(Math.max(totalPages, 0), MAX_LAYOUT_SCAN_PAGES);
  const pages = [];
  const pageTypes = [];
  let totalItemsCount = 0;
  let complexTransformItems = 0;
  let nonEmptyTextItemsTotal = 0;
  let itemLimitExceeded = false;
  let scannedPagesCompleted = 0;
  let geometryError = false;

  if (scanPagesCount === 0) {
    return {
      geometry: {
        available: false,
        coverage: 0,
        scannedPagesCount: 0,
        totalPages,
        scanLimit: MAX_LAYOUT_SCAN_PAGES,
        exceededScanLimit: false,
        itemLimitExceeded: false,
        hasComplexTransforms: false,
        pages: [],
        extractionMs: 0,
      },
      pageTypes: [],
    };
  }

  let doc;
  try {
    doc = await parser.load();
  } catch {
    return {
      geometry: {
        available: false,
        coverage: 0,
        scannedPagesCount: 0,
        totalPages,
        scanLimit: MAX_LAYOUT_SCAN_PAGES,
        exceededScanLimit: totalPages > MAX_LAYOUT_SCAN_PAGES,
        itemLimitExceeded: false,
        hasComplexTransforms: false,
        pages: [],
        extractionMs: Date.now() - geomStart,
      },
      pageTypes: [],
    };
  }

  for (let pageNum = 1; pageNum <= scanPagesCount; pageNum++) {
    let page = null;
    try {
      page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent({
        includeMarkedContent: false,
        disableNormalization: false,
      });

      const rawItems = Array.isArray(tc?.items) ? tc.items : [];
      const styles = tc?.styles && typeof tc.styles === "object" ? tc.styles : {};

      if (rawItems.length > MAX_TEXT_ITEMS_PER_PAGE || totalItemsCount + rawItems.length > MAX_TOTAL_TEXT_ITEMS) {
        itemLimitExceeded = true;
      }

      const items = [];
      let pageNonEmptyCount = 0;
      let pageComplexCount = 0;

      if (!itemLimitExceeded) {
        for (let idx = 0; idx < rawItems.length; idx++) {
          const item = rawItems[idx];
          if (!item || typeof item.str !== "string") continue;
          const str = item.str;
          const trimmed = str.trim();
          if (!trimmed) continue;

          pageNonEmptyCount += 1;
          nonEmptyTextItemsTotal += 1;

          const itemTx =
            Array.isArray(item.transform) && item.transform.length === 6
              ? item.transform
              : [10, 0, 0, 10, 0, 0];
          const m = transformMatrix(viewport.transform, itemTx);

          const style = styles[item.fontName] || {};
          const fontSize = Math.hypot(m[2], m[3]) || Number(item.height) || 10;
          const isComplex =
            Boolean(style.vertical) ||
            Math.abs(m[1]) > 0.05 * Math.max(1, Math.abs(m[0])) ||
            Math.abs(m[2]) > 0.05 * Math.max(1, Math.abs(m[3])) ||
            m[0] <= 0 ||
            m[3] >= 0;

          if (isComplex) {
            pageComplexCount += 1;
            complexTransformItems += 1;
          }

          const ascentRatio =
            Number.isFinite(style.ascent) && style.ascent > 0 && style.ascent <= 1.5
              ? style.ascent
              : 0.85;
          const descentRatio =
            Number.isFinite(style.descent) && style.descent < 0 && Math.abs(style.descent) <= 0.8
              ? Math.abs(style.descent)
              : 0.22;

          const baselineX = m[4];
          const baselineY = m[5];
          const yTop = baselineY - fontSize * ascentRatio;
          const yBottom = baselineY + fontSize * descentRatio;
          const width = Math.max(0, Number(item.width) || 0);
          const height = Math.max(fontSize * 0.6, yBottom - yTop);

          items.push({
            str,
            x: baselineX,
            xEnd: baselineX + width,
            yTop,
            yBottom,
            baselineY,
            width,
            height,
            fontSize,
            fontName: item.fontName || null,
            fontFamily: style.fontFamily || null,
            hasEOL: Boolean(item.hasEOL),
            isComplexTransform: isComplex,
            page: pageNum,
            streamIndex: idx,
          });
        }
      }

      totalItemsCount += rawItems.length;
      scannedPagesCompleted += 1;

      const pText = String(pageTexts[pageNum - 1] || "");
      const alphaNum = (pText.match(/[a-zA-Z0-9]/g) || []).length;
      const wordCount = pText.trim() ? pText.trim().split(/\s+/).filter(Boolean).length : 0;

      // Classify zero/low-text pages accurately via operator list (never assume 0-text = scanned)
      let contentType = "text";
      if (alphaNum === 0) {
        try {
          const opList = await page.getOperatorList();
          const fnArray = Array.isArray(opList?.fnArray) ? opList.fnArray : [];
          let imageOps = 0;
          let vectorPathOps = 0;
          for (let k = 0; k < fnArray.length; k++) {
            const op = fnArray[k];
            if (
              op === PDFJS_OPS.PAINT_IMAGE_XOBJECT ||
              op === PDFJS_OPS.PAINT_INLINE_IMAGE_XOBJECT ||
              op === PDFJS_OPS.PAINT_IMAGE_MASK_XOBJECT
            ) {
              imageOps += 1;
            } else if (
              op === PDFJS_OPS.CONSTRUCT_PATH ||
              op === PDFJS_OPS.STROKE ||
              op === PDFJS_OPS.FILL ||
              op === PDFJS_OPS.EO_FILL
            ) {
              vectorPathOps += 1;
            }
          }
          if (imageOps > 0) contentType = "image_only";
          else if (vectorPathOps >= 6) contentType = "vector_outlined";
          else contentType = "blank";
        } catch {
          contentType = "unknown";
        }
      } else if (wordCount < 15 || alphaNum < 25) {
        contentType = "short_text";
      }

      pageTypes.push({
        pageNumber: pageNum,
        contentType,
        wordCount,
        alphaNumCount: alphaNum,
        textItemCount: pageNonEmptyCount,
        width: viewport.width,
        height: viewport.height,
        rotation: Number(page.rotate || 0),
        hasComplexTransform:
          pageNonEmptyCount > 0 && pageComplexCount / pageNonEmptyCount > 0.15,
        processedCleanly: true,
      });

      if (!itemLimitExceeded) {
        pages.push({
          pageNumber: pageNum,
          width: viewport.width,
          height: viewport.height,
          rotation: Number(page.rotate || 0),
          items,
        });
      }
    } catch {
      geometryError = true;
      pageTypes.push({
        pageNumber: pageNum,
        contentType: "unknown",
        wordCount: 0,
        alphaNumCount: 0,
        textItemCount: 0,
        width: 0,
        height: 0,
        rotation: 0,
        hasComplexTransform: false,
        processedCleanly: false,
      });
    } finally {
      if (page && typeof page.cleanup === "function") {
        page.cleanup();
      }
    }
  }

  // Record remaining unscanned pages beyond MAX_LAYOUT_SCAN_PAGES without running geometry
  for (let p = scanPagesCount + 1; p <= totalPages; p++) {
    const pText = String(pageTexts[p - 1] || "");
    const alphaNum = (pText.match(/[a-zA-Z0-9]/g) || []).length;
    const wordCount = pText.trim() ? pText.trim().split(/\s+/).filter(Boolean).length : 0;
    pageTypes.push({
      pageNumber: p,
      contentType: alphaNum > 0 ? (wordCount < 15 ? "short_text" : "text") : "unknown",
      wordCount,
      alphaNumCount: alphaNum,
      textItemCount: null,
      width: 0,
      height: 0,
      rotation: 0,
      hasComplexTransform: false,
      processedCleanly: true,
    });
  }

  const complexRatio =
    nonEmptyTextItemsTotal > 0 ? complexTransformItems / nonEmptyTextItemsTotal : 0;
  const hasComplexTransforms = complexRatio > 0.15;
  const allPagesScanned = totalPages > 0 && scannedPagesCompleted === totalPages;

  return {
    geometry: {
      available:
        allPagesScanned &&
        !geometryError &&
        !itemLimitExceeded &&
        !hasComplexTransforms,
      coverage: totalPages > 0 ? scannedPagesCompleted / totalPages : 0,
      scannedPagesCount: scannedPagesCompleted,
      totalPages,
      scanLimit: MAX_LAYOUT_SCAN_PAGES,
      exceededScanLimit: totalPages > MAX_LAYOUT_SCAN_PAGES,
      itemLimitExceeded,
      hasComplexTransforms,
      pages: itemLimitExceeded ? [] : pages,
      extractionMs: Date.now() - geomStart,
    },
    pageTypes,
  };
};

/**
 * Extracts text, page structure, coordinate geometry, page classifications,
 * hyperlink annotations, metadata, and bounded table signals in a single parser lifecycle.
 */
const extractPdfData = async (pdfBuffer) => {
  const totalStart = Date.now();
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
    return {
      status: "empty",
      readable: false,
      hasMeaningfulText: false,
      text: "",
      pages: [],
      totalPages: 0,
      info: {},
      pageInfos: [],
      links: [],
      linkExtractionAvailable: false,
      tablesDetectedCount: 0,
      tableCheckRan: false,
      geometry: null,
      pageTypes: [],
      timings: { totalExtractMs: Date.now() - totalStart },
      errorType: "empty_buffer",
      errorMessage: "Uploaded file is empty.",
    };
  }

  const parser = new PDFParse({ data: pdfBuffer });

  try {
    const textStart = Date.now();
    let textResult;
    try {
      textResult = await parser.getText({ pageJoiner: "" });
    } catch (err) {
      const name = err?.name || "";
      const msg = String(err?.message || "");

      if (
        name === "PasswordException" ||
        /password|encrypted/i.test(msg)
      ) {
        return {
          status: "password_protected",
          readable: false,
          hasMeaningfulText: false,
          text: "",
          pages: [],
          totalPages: 0,
          info: {},
          pageInfos: [],
          links: [],
          tablesDetectedCount: 0,
          tableCheckRan: false,
          geometry: null,
          pageTypes: [],
          timings: { totalExtractMs: Date.now() - totalStart },
          errorType: "password_protected",
          errorMessage:
            "This PDF is password-protected and cannot be opened without a password.",
        };
      }

      return {
        status: "corrupted",
        readable: false,
        hasMeaningfulText: false,
        text: "",
        pages: [],
        totalPages: 0,
        info: {},
        pageInfos: [],
        links: [],
        tablesDetectedCount: 0,
        tableCheckRan: false,
        geometry: null,
        pageTypes: [],
        timings: { totalExtractMs: Date.now() - totalStart },
        errorType: name || "invalid_pdf",
        errorMessage:
          "Invalid or corrupted PDF file. Please upload a valid text-based PDF.",
      };
    }
    const pdfTextMs = Date.now() - textStart;

    const pages = Array.isArray(textResult?.pages) ? textResult.pages : [];
    const pageTexts = pages.map((p) => String(p?.text || ""));
    const combinedText =
      pageTexts.length > 0
        ? pageTexts.join("\n").trim()
        : String(textResult?.text || "").trim();
    const totalPages = Number(textResult?.total || pages.length || 0);

    const infoStart = Date.now();
    let infoResult = {};
    let linkExtractionAvailable = false;
    try {
      infoResult = await parser.getInfo({ parsePageInfo: true });
      linkExtractionAvailable = Array.isArray(infoResult?.pages);
    } catch {
      infoResult = { total: totalPages, info: {}, pages: [] };
      linkExtractionAvailable = false;
    }
    const pdfInfoMs = Date.now() - infoStart;

    const pageInfos = Array.isArray(infoResult?.pages) ? infoResult.pages : [];
    const links = pageInfos.flatMap((p) =>
      Array.isArray(p?.links) ? p.links : []
    );
    const info =
      infoResult?.info && typeof infoResult.info === "object"
        ? infoResult.info
        : {};

    const { geometry, pageTypes } = await extractPdfGeometryAndPageTypes({
      parser,
      totalPages,
      pageTexts,
    });

    const alphaNumCount = (combinedText.match(/[a-zA-Z0-9]/g) || []).length;
    const hasMeaningfulText = combinedText.length >= 10 && alphaNumCount >= 6;

    if (!combinedText || !hasMeaningfulText) {
      const hasImagePage = pageTypes.some((p) => p.contentType === "image_only");
      const hasVectorPage = pageTypes.some((p) => p.contentType === "vector_outlined");
      let status = "empty";
      let errorType = "empty_pdf";
      let errorMessage = "PDF contains no selectable or graphic content.";

      if (hasImagePage) {
        status = "image_only";
        errorType = "no_extractable_text";
        errorMessage =
          "Could not extract readable text from this PDF (image-only or scanned document; OCR is not enabled).";
      } else if (hasVectorPage) {
        status = "vector_outlined";
        errorType = "vector_outlined_text";
        errorMessage =
          "PDF contains vector paths without selectable text characters (OCR is not enabled).";
      }

      return {
        status,
        readable: true,
        hasMeaningfulText: false,
        text: combinedText,
        pages: pageTexts,
        totalPages,
        info,
        permission: infoResult?.permission || null,
        pageInfos,
        links,
        linkExtractionAvailable,
        tablesDetectedCount: 0,
        tableCheckRan: false,
        geometry,
        pageTypes,
        timings: {
          pdfTextMs,
          pdfInfoMs,
          geometryExtractMs: geometry.extractionMs,
          tableCheckMs: 0,
          totalExtractMs: Date.now() - totalStart,
        },
        errorType,
        errorMessage,
      };
    }

    // Only run getTable() when tabs or high line density suggest possible vector grids,
    // and bound scanning to MAX_TABLE_SCAN_PAGES for predictable latency.
    const tableStart = Date.now();
    const hasTabSeparators = combinedText.includes("\t");
    let tablesDetectedCount = 0;
    let tableCheckRan = false;

    if (hasTabSeparators || totalPages <= MAX_TABLE_SCAN_PAGES) {
      try {
        const tableResult = await parser.getTable({
          first: Math.min(Math.max(totalPages, 1), MAX_TABLE_SCAN_PAGES),
        });
        tableCheckRan = true;
        tablesDetectedCount = Array.isArray(tableResult?.mergedTables)
          ? tableResult.mergedTables.length
          : 0;
      } catch {
        tableCheckRan = false;
      }
    }
    const tableCheckMs = Date.now() - tableStart;

    return {
      status: "ok",
      readable: true,
      hasMeaningfulText: true,
      text: combinedText,
      pages: pageTexts,
      totalPages,
      info,
      permission: infoResult?.permission || null,
      pageInfos,
      links,
      linkExtractionAvailable,
      tablesDetectedCount,
      tableCheckRan,
      geometry,
      pageTypes,
      timings: {
        pdfTextMs,
        pdfInfoMs,
        geometryExtractMs: geometry.extractionMs,
        tableCheckMs,
        totalExtractMs: Date.now() - totalStart,
      },
      errorType: null,
      errorMessage: null,
    };
  } finally {
    await parser.destroy();
  }
};

module.exports = {
  extractPdfData,
  extractPdfGeometryAndPageTypes,
  transformMatrix,
  MAX_TABLE_SCAN_PAGES,
  MAX_LAYOUT_SCAN_PAGES,
  MAX_TEXT_ITEMS_PER_PAGE,
  MAX_TOTAL_TEXT_ITEMS,
};
