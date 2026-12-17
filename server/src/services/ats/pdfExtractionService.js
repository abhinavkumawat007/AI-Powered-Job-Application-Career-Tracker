const { PDFParse } = require("pdf-parse");

const MAX_TABLE_SCAN_PAGES = 5;

/**
 * Extracts text, page structure, hyperlink annotations, metadata, and bounded
 * table signals from a PDF buffer in a single parser lifecycle.
 */
const extractPdfData = async (pdfBuffer) => {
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
      errorType: "empty_buffer",
      errorMessage: "Uploaded file is empty.",
    };
  }

  const parser = new PDFParse({ data: pdfBuffer });

  try {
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
        errorType: name || "invalid_pdf",
        errorMessage:
          "Invalid or corrupted PDF file. Please upload a valid text-based PDF.",
      };
    }

    const pages = Array.isArray(textResult?.pages) ? textResult.pages : [];
    const pageTexts = pages.map((p) => String(p?.text || ""));
    const combinedText =
      pageTexts.length > 0
        ? pageTexts.join("\n").trim()
        : String(textResult?.text || "").trim();
    const totalPages = Number(textResult?.total || pages.length || 0);

    let infoResult = {};
    let linkExtractionAvailable = false;
    try {
      infoResult = await parser.getInfo({ parsePageInfo: true });
      linkExtractionAvailable = Array.isArray(infoResult?.pages);
    } catch {
      infoResult = { total: totalPages, info: {}, pages: [] };
      linkExtractionAvailable = false;
    }

    const pageInfos = Array.isArray(infoResult?.pages) ? infoResult.pages : [];
    const links = pageInfos.flatMap((p) =>
      Array.isArray(p?.links) ? p.links : []
    );
    const info = infoResult?.info && typeof infoResult.info === "object"
      ? infoResult.info
      : {};

    const alphaNumCount = (combinedText.match(/[a-zA-Z0-9]/g) || []).length;
    const hasMeaningfulText = combinedText.length >= 20 && alphaNumCount >= 10;

    if (!combinedText || !hasMeaningfulText) {
      return {
        status: totalPages > 0 ? "image_only" : "empty",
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
        errorType: totalPages > 0 ? "no_extractable_text" : "empty_pdf",
        errorMessage:
          totalPages > 0
            ? "Could not extract readable text from this PDF (it may be an image-only or scanned document; OCR is not enabled)."
            : "PDF contains no readable content.",
      };
    }

    // Only run getTable() when tabs or high line density suggest possible vector grids,
    // and bound scanning to MAX_TABLE_SCAN_PAGES for predictable latency.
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
      errorType: null,
      errorMessage: null,
    };
  } finally {
    await parser.destroy();
  }
};

module.exports = {
  extractPdfData,
  MAX_TABLE_SCAN_PAGES,
};
