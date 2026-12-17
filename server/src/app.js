const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const applicationRoutes = require("./routes/applicationRoutes");
const aiRoutes = require("./routes/aiRoutes");
const resumeRoutes = require("./routes/resumeRoutes");
const jobMatchRoutes = require("./routes/jobMatchRoutes");
const resumeImproveRoutes = require("./routes/resumeImproveRoutes");
const { createCorsOptions } = require("./config/corsConfig");

const createApp = ({ env = process.env, silentDiagnostics = false } = {}) => {
  const app = express();
  const { config: corsConfig, corsOptions } = createCorsOptions(env);

  if (corsConfig.diagnostic && !silentDiagnostics) {
    console.warn(`[CORS] ${corsConfig.diagnostic}`);
  }

  app.use(cors(corsOptions));
  app.use(express.json());

  app.use("/api/auth", authRoutes);
  app.use("/api/applications", applicationRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api/resume", resumeRoutes);
  app.use("/api/job-match", jobMatchRoutes);
  app.use("/api/resume-improve", resumeImproveRoutes);

  app.get("/api/health", (req, res) => {
    res.json({
      success: true,
      message: "AI Career Tracker API is running 🚀",
    });
  });

  // Centralized error middleware (Multer file-type/size & JSON errors)
  app.use((err, req, res, next) => {
    if (!err) return next();

    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        success: false,
        message: "File too large. Maximum allowed PDF size is 5MB.",
      });
    }

    if (err.message === "Only PDF files are allowed") {
      return res.status(400).json({
        success: false,
        message: "Only PDF files are allowed.",
      });
    }

    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON payload.",
      });
    }

    console.error("Unhandled server error:", err.message || "Server error");
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || "Internal server error",
    });
  });

  return app;
};

module.exports = {
  createApp,
};
