const fs = require("fs");
const { extractPdfData } = require("../services/ats/pdfExtractionService");
const {
  parsePdfToResumeImportPreview,
} = require("../services/resumeImport/resumeImportService");

const safeUnlinkTempFile = (filePath) => {
  if (!filePath) return;
  fs.unlink(filePath, (err) => {
    if (err && err.code !== "ENOENT") {
      console.error("[ResumeImport] Failed to unlink temporary file:", err.code || "ERR");
    }
  });
};

const createResumeImportController = ({ extractPdfFn = extractPdfData } = {}) => {
  const previewResumeImport = async (req, res) => {
    let uploadedPath = null;
    let clientAborted = false;
    const onAborted = () => {
      clientAborted = true;
    };

    if (typeof req.on === "function") {
      req.on("aborted", onAborted);
    }

    try {
      if (!req.file || !req.file.path) {
        return res.status(400).json({
          success: false,
          code: "MISSING_PDF",
          message: "Please select a text-based PDF resume (up to 5 MB) to import.",
        });
      }

      uploadedPath = req.file.path;
      const pdfBuffer = await fs.promises.readFile(uploadedPath);
      if (clientAborted || res.writableEnded) return;

      const extraction = await extractPdfFn(pdfBuffer);
      if (clientAborted || res.writableEnded) return;

      const preview = parsePdfToResumeImportPreview({
        extraction,
        originalFilename: req.file.originalname || "imported-resume.pdf",
      });

      if (!preview.ok) {
        return res.status(preview.error.statusCode || 400).json({
          success: false,
          code: String(preview.error.errorType || "UNREADABLE_PDF").toUpperCase(),
          message: preview.error.message,
        });
      }

      return res.status(200).json({
        success: true,
        proposedDraft: preview.proposedDraft,
        diagnostics: preview.diagnostics,
        hasBlockingIssues: preview.hasBlockingIssues,
      });
    } catch (error) {
      if (clientAborted || res.writableEnded) return;
      console.error(
        "[ResumeImport:preview] unexpected error:",
        error?.name || "Error",
        error?.code || ""
      );
      return res.status(500).json({
        success: false,
        code: "IMPORT_PREVIEW_ERROR",
        message: "Failed to parse uploaded resume PDF.",
      });
    } finally {
      if (typeof req.off === "function") {
        req.off("aborted", onAborted);
      } else if (typeof req.removeListener === "function") {
        req.removeListener("aborted", onAborted);
      }
      safeUnlinkTempFile(uploadedPath);
    }
  };

  return { previewResumeImport };
};

const defaultController = createResumeImportController();

module.exports = {
  createResumeImportController,
  ...defaultController,
};
