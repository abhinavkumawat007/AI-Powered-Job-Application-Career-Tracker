const express = require("express");
const protect = require("../middlewares/authMiddleware");
const upload = require("../middlewares/uploadMiddleware");
const { createResumeBuilderController } = require("../controllers/resumeBuilderController");
const { createResumeImportController } = require("../controllers/resumeImportController");

const RESUME_JSON_LIMIT = "256kb";

const createResumeBuilderRouter = ({
  ResumeModel,
  authMiddleware = protect,
  uploadMiddleware = upload,
  extractPdfFn,
} = {}) => {
  const router = express.Router();
  const controller = createResumeBuilderController({ ResumeModel });
  const importController = createResumeImportController({ extractPdfFn });

  router.use(authMiddleware);

  // Mount multipart PDF import preview BEFORE express.json() and BEFORE parameterized /:id routes
  router.post(
    "/import/preview",
    uploadMiddleware.single("resume"),
    importController.previewResumeImport
  );

  router.use(express.json({ limit: RESUME_JSON_LIMIT }));

  router.post("/", controller.createResume);
  router.get("/", controller.listResumes);
  router.post("/:id/duplicate", controller.duplicateResume);
  router.get("/:id", controller.getResumeById);
  router.patch("/:id", controller.updateResume);
  router.delete("/:id", controller.deleteResume);

  return router;
};

module.exports = createResumeBuilderRouter();
module.exports.createResumeBuilderRouter = createResumeBuilderRouter;
module.exports.RESUME_JSON_LIMIT = RESUME_JSON_LIMIT;
