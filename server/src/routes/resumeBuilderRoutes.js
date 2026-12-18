const express = require("express");
const protect = require("../middlewares/authMiddleware");
const { createResumeBuilderController } = require("../controllers/resumeBuilderController");

const RESUME_JSON_LIMIT = "256kb";

const createResumeBuilderRouter = ({ ResumeModel, authMiddleware = protect } = {}) => {
  const router = express.Router();
  const controller = createResumeBuilderController({ ResumeModel });

  router.use(authMiddleware);
  router.use(express.json({ limit: RESUME_JSON_LIMIT }));

  router.post("/", controller.createResume);
  router.get("/", controller.listResumes);
  router.get("/:id", controller.getResumeById);
  router.patch("/:id", controller.updateResume);
  router.delete("/:id", controller.deleteResume);

  return router;
};

module.exports = createResumeBuilderRouter();
module.exports.createResumeBuilderRouter = createResumeBuilderRouter;
module.exports.RESUME_JSON_LIMIT = RESUME_JSON_LIMIT;
