const Resume = require("../models/Resume");
const {
  ResumeValidationError,
  isStrictObjectId,
} = require("../utils/resumeBuilderValidator");
const {
  createResumeDraft,
  listUserResumes,
  getOwnedResume,
  updateOwnedResume,
  deleteOwnedResume,
} = require("../services/resumeBuilderService");

const handleResumeError = (res, error, context) => {
  if (error instanceof ResumeValidationError) {
    return res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }

  if (error?.name === "ValidationError" || error?.name === "StrictModeError") {
    return res.status(400).json({
      success: false,
      code: "SCHEMA_VALIDATION_ERROR",
      message: "Resume payload violates schema validation constraints.",
    });
  }

  if (error?.name === "CastError") {
    return res.status(400).json({
      success: false,
      code: "INVALID_IDENTIFIER",
      message: "Invalid resume identifier.",
    });
  }

  // Never log raw resume content, PII, or request bodies.
  console.error(
    `[ResumeBuilder:${context}] unexpected error:`,
    error?.name || "Error",
    error?.code || ""
  );
  return res.status(500).json({
    success: false,
    message: "Failed to process resume request.",
  });
};

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{8,80}$/;

const createResumeBuilderController = ({ ResumeModel = Resume } = {}) => {
  const createResume = async (req, res) => {
    try {
      const rawKey =
        typeof req.get === "function"
          ? req.get("Idempotency-Key")
          : req.headers?.["idempotency-key"];
      let idempotencyKey = null;
      if (rawKey !== undefined && rawKey !== null && String(rawKey).trim() !== "") {
        const cleanKey = String(rawKey).trim();
        if (!IDEMPOTENCY_KEY_REGEX.test(cleanKey)) {
          return res.status(400).json({
            success: false,
            code: "INVALID_IDEMPOTENCY_KEY",
            message: "Invalid Idempotency-Key header format.",
          });
        }
        idempotencyKey = cleanKey;
      }

      const result = await createResumeDraft({
        userId: req.user._id,
        body: req.body,
        idempotencyKey,
        ResumeModel,
      });

      if (result.idempotentReplay) {
        return res.status(200).json({
          success: true,
          resume: result.resume,
          idempotentReplay: true,
        });
      }

      return res.status(201).json({
        success: true,
        resume: result.resume,
      });
    } catch (error) {
      return handleResumeError(res, error, "create");
    }
  };

  const listResumes = async (req, res) => {
    try {
      const result = await listUserResumes({
        userId: req.user._id,
        query: req.query,
        ResumeModel,
      });
      return res.status(200).json({
        success: true,
        resumes: result.resumes,
        pagination: result.pagination,
      });
    } catch (error) {
      return handleResumeError(res, error, "list");
    }
  };

  const getResumeById = async (req, res) => {
    try {
      if (!isStrictObjectId(req.params.id)) {
        return res.status(400).json({
          success: false,
          code: "INVALID_IDENTIFIER",
          message: "Invalid resume identifier.",
        });
      }

      const resume = await getOwnedResume({
        userId: req.user._id,
        resumeId: req.params.id,
        ResumeModel,
      });

      if (!resume) {
        return res.status(404).json({
          success: false,
          message: "Resume not found.",
        });
      }

      return res.status(200).json({
        success: true,
        resume,
      });
    } catch (error) {
      return handleResumeError(res, error, "getById");
    }
  };

  const updateResume = async (req, res) => {
    try {
      if (!isStrictObjectId(req.params.id)) {
        return res.status(400).json({
          success: false,
          code: "INVALID_IDENTIFIER",
          message: "Invalid resume identifier.",
        });
      }

      const result = await updateOwnedResume({
        userId: req.user._id,
        resumeId: req.params.id,
        body: req.body,
        ResumeModel,
      });

      if (result.status === "not_found") {
        return res.status(404).json({
          success: false,
          message: "Resume not found.",
        });
      }

      if (result.status === "conflict") {
        return res.status(409).json({
          success: false,
          code: "REVISION_CONFLICT",
          message:
            "Resume was updated elsewhere. Reload the latest version before saving.",
          currentRevision: result.currentRevision,
        });
      }

      return res.status(200).json({
        success: true,
        resume: result.resume,
        unchanged: result.unchanged,
      });
    } catch (error) {
      return handleResumeError(res, error, "update");
    }
  };

  const deleteResume = async (req, res) => {
    try {
      if (!isStrictObjectId(req.params.id)) {
        return res.status(400).json({
          success: false,
          code: "INVALID_IDENTIFIER",
          message: "Invalid resume identifier.",
        });
      }

      const deleted = await deleteOwnedResume({
        userId: req.user._id,
        resumeId: req.params.id,
        ResumeModel,
      });

      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: "Resume not found.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Resume deleted.",
      });
    } catch (error) {
      return handleResumeError(res, error, "delete");
    }
  };

  return {
    createResume,
    listResumes,
    getResumeById,
    updateResume,
    deleteResume,
  };
};

const defaultController = createResumeBuilderController();

module.exports = {
  createResumeBuilderController,
  ...defaultController,
};
