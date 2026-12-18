import { buildResumePreviewModel } from "./resumePreviewModel.js";
import { validateTemplateSettings } from "./resumeBuilderValidation.js";
import { planResumePdfPages } from "./resumePdfLayout.js";
import {
  FONT_FAMILY_KEYS,
  findUnsupportedModelCharacters,
  loadLiberationFonts,
} from "./resumePdfFonts.js";

export class PdfExportError extends Error {
  constructor(message, code = "PDF_EXPORT_ERROR", details = null) {
    super(message);
    this.name = "PdfExportError";
    this.code = code;
    this.details = details;
  }
}

function resolvePdfDocumentCtor(mod) {
  if (typeof mod === "function") return mod;
  if (typeof mod?.default === "function") return mod.default;
  if (typeof mod?.default?.default === "function") return mod.default.default;
  throw new PdfExportError(
    "PDF generation engine could not be initialized.",
    "PDFKIT_LOAD_FAILED"
  );
}

function formatUnsupportedMessage(findings) {
  const sample = findings
    .slice(0, 4)
    .map((f) => {
      const reason =
        f.reasonCategory === "rendering_limitation"
          ? `${f.script} — rendering unsupported`
          : `${f.script} on ${f.fontName || f.styleKey}`;
      return `"${f.char}" (${reason}, in ${f.location})`;
    })
    .join(", ");
  const extra = findings.length > 4 ? ` and ${findings.length - 4} more` : "";
  return `Cannot export PDF: found characters not supported by PDF export (${sample}${extra}). Replace or remove unsupported characters so no text is lost or corrupted.`;
}

function concatUint8Arrays(chunks) {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Dynamically loads PDFKit + OFL Liberation Sans fonts, checks character coverage,
 * plans deterministic pages from buildResumePreviewModel, and renders a native
 * text-selectable, hyperlink-annotated PDF byte buffer purely in memory.
 */
export async function generateResumePdfBytes(draftSnapshot, options = {}) {
  const startMs =
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  const checkCancelled =
    typeof options.checkCancelled === "function" ? options.checkCancelled : () => false;

  if (checkCancelled()) {
    throw new PdfExportError("PDF export cancelled.", "EXPORT_CANCELLED");
  }

  if (!draftSnapshot || typeof draftSnapshot !== "object") {
    throw new PdfExportError("No resume draft is available to export.", "EMPTY_DRAFT");
  }

  const templateErrors = validateTemplateSettings(draftSnapshot.templateSettings);
  if (Object.keys(templateErrors).length > 0) {
    const firstMsg = Object.values(templateErrors)[0];
    throw new PdfExportError(
      `Invalid formatting settings: ${firstMsg}`,
      "INVALID_TEMPLATE_SETTINGS",
      templateErrors
    );
  }

  const previewModel = buildResumePreviewModel(draftSnapshot);
  if (previewModel.isEmptyDraft) {
    throw new PdfExportError(
      "Add your name, contact info, or at least one populated section before downloading a PDF.",
      "EMPTY_DRAFT"
    );
  }

  // Lazy-load PDFKit and OFL font binaries only when export runs
  const [pdfkitMod, fonts] = await Promise.all([
    import("pdfkit"),
    loadLiberationFonts(),
  ]);

  if (checkCancelled()) {
    throw new PdfExportError("PDF export cancelled.", "EXPORT_CANCELLED");
  }

  const PDFDocument = resolvePdfDocumentCtor(pdfkitMod);
  const safeTitle =
    typeof draftSnapshot.title === "string" && draftSnapshot.title.trim()
      ? draftSnapshot.title.trim()
      : previewModel.header?.fullName || "Resume";

  const doc = new PDFDocument({
    size: [previewModel.settings.pageSpec.widthPt, previewModel.settings.pageSpec.heightPt],
    margin: 0,
    autoFirstPage: false,
    compress: true,
    font: null,
    info: {
      Title: safeTitle,
      Creator: "CareerAI Resume Builder",
      Producer: "CareerAI",
    },
  });

  doc.registerFont(FONT_FAMILY_KEYS.regular, fonts.regular);
  doc.registerFont(FONT_FAMILY_KEYS.bold, fonts.bold);
  doc.registerFont(FONT_FAMILY_KEYS.italic, fonts.italic);
  doc.registerFont(FONT_FAMILY_KEYS.boldItalic, fonts.boldItalic);

  // Inspect rendering limitations and glyph coverage across ALL registered font faces
  const fontkitFontsByStyle = {};
  for (const styleKey of ["regular", "bold", "italic", "boldItalic"]) {
    doc.font(FONT_FAMILY_KEYS[styleKey]).fontSize(previewModel.settings.fontSizePt);
    const face = doc._font?.font;
    if (!face) {
      throw new PdfExportError(
        `Embedded ${styleKey} font metrics could not be inspected.`,
        "FONT_LOAD_FAILED"
      );
    }
    fontkitFontsByStyle[styleKey] = face;
  }
  doc.font(FONT_FAMILY_KEYS.regular).fontSize(previewModel.settings.fontSizePt);

  const unsupported = findUnsupportedModelCharacters(previewModel, fontkitFontsByStyle);
  if (unsupported.length > 0) {
    throw new PdfExportError(
      formatUnsupportedMessage(unsupported),
      "UNSUPPORTED_CHARACTERS",
      unsupported
    );
  }

  const widthCache = new Map();
  let activeStyleKey = FONT_FAMILY_KEYS.regular;
  let activeSizePt = previewModel.settings.fontSizePt;

  const measureWidth = (text, styleKey = "regular", sizePt = previewModel.settings.fontSizePt) => {
    const str = String(text ?? "");
    if (!str) return 0;
    const fontKey = FONT_FAMILY_KEYS[styleKey] || FONT_FAMILY_KEYS.regular;
    const cacheKey = `${fontKey}|${sizePt}|${str}`;
    if (widthCache.has(cacheKey)) return widthCache.get(cacheKey);

    if (activeStyleKey !== fontKey) {
      doc.font(fontKey);
      activeStyleKey = fontKey;
    }
    if (activeSizePt !== sizePt) {
      doc.fontSize(sizePt);
      activeSizePt = sizePt;
    }
    const w = doc.widthOfString(str);
    widthCache.set(cacheKey, w);
    return w;
  };

  const plan = planResumePdfPages(previewModel, measureWidth);
  if (!plan.pages.length) {
    throw new PdfExportError(
      "No printable resume content found after filtering empty or hidden sections.",
      "NO_PRINTABLE_CONTENT"
    );
  }

  const chunks = [];
  let streamFailed = null;
  const finishPromise = new Promise((resolve, reject) => {
    doc.on("data", (chunk) => {
      chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
    });
    doc.on("error", (err) => {
      streamFailed = err;
      reject(err);
    });
    doc.on("end", () => {
      if (!streamFailed) resolve();
    });
  });

  for (const page of plan.pages) {
    if (checkCancelled()) {
      throw new PdfExportError("PDF export cancelled.", "EXPORT_CANCELLED");
    }

    doc.addPage({
      size: [page.widthPt, page.heightPt],
      margin: 0,
    });

    for (const op of page.ops) {
      if (op.type === "rule") {
        doc
          .save()
          .lineWidth(op.lineWidth)
          .strokeColor(op.color || "#18181b")
          .moveTo(op.x1, op.y)
          .lineTo(op.x2, op.y)
          .stroke()
          .restore();
        continue;
      }

      if (op.type === "text") {
        const fontKey = FONT_FAMILY_KEYS[op.styleKey] || FONT_FAMILY_KEYS.regular;
        doc
          .font(fontKey)
          .fontSize(op.fontSizePt)
          .fillColor("#000000")
          .text(op.text, op.x, op.y, {
            lineBreak: false,
            underline: Boolean(op.underline),
          });
        continue;
      }

      if (op.type === "link" && op.url) {
        doc.link(op.x, op.y, op.widthPt, op.heightPt, op.url);
      }
    }
  }

  doc.end();
  await finishPromise;

  if (checkCancelled()) {
    throw new PdfExportError("PDF export cancelled.", "EXPORT_CANCELLED");
  }

  const bytes = concatUint8Arrays(chunks);
  const endMs =
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();

  return {
    bytes,
    pageCount: plan.pageCount,
    pageSpec: plan.pageSpec,
    durationMs: Number((endMs - startMs).toFixed(2)),
  };
}
