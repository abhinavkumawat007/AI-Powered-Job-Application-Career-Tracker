const express = require("express");
const router = express.Router();

const protect = require("../middlewares/authMiddleware");
const upload = require("../middlewares/uploadMiddleware");

const {
  analyzeResume,
  getResumeFeedback,
} = require("../controllers/resumeController");

router.post(
  "/analyze",
  protect,
  upload.single("resume"),
  analyzeResume
);

router.post("/feedback", protect, getResumeFeedback);

module.exports = router;
