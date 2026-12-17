const express = require("express");
const router = express.Router();

const protect = require("../middlewares/authMiddleware");
const upload = require("../middlewares/uploadMiddleware");

const {
  matchJobDescription,
  getJobMatchFeedback,
} = require("../controllers/jobMatchController");

router.post(
  "/match",
  protect,
  upload.single("resume"),
  matchJobDescription
);

router.post("/feedback", protect, getJobMatchFeedback);

module.exports = router;
