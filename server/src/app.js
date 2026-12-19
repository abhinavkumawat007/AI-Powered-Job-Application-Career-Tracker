const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const applicationRoutes = require("./routes/applicationRoutes");
const aiRoutes = require("./routes/aiRoutes");
const resumeRoutes = require("./routes/resumeRoutes");
const jobMatchRoutes = require("./routes/jobMatchRoutes");
const resumeImproveRoutes = require("./routes/resumeImproveRoutes");
const { createResumeBuilderRouter } = require("./routes/resumeBuilderRoutes");
const { createCorsOptions } = require("./config/corsConfig");

const parseTrustProxy = (value) => {
  if (value === undefined || value === null || value === "" || value === "false" || value === "0") {
    return false;
  }
  if (value === "true") return 1;
  const num = Number(value);
  if (Number.isInteger(num) && num >= 0) return num;
  return value;
};

const createApp = ({
  env = process.env,
  silentDiagnostics = false,
  resumeModel,
  authMiddleware,
  authRouter,
} = {}) => {
  const app = express();
  app.set("trust proxy", parseTrustProxy(env.TRUST_PROXY));
  const { config: corsConfig, corsOptions } = createCorsOptions(env);

  if (corsConfig.diagnostic && !silentDiagnostics) {
    console.warn(`[CORS] ${corsConfig.diagnostic}`);
  }

  app.use(cors(corsOptions));

  // Mount Resume Builder before global express.json() so its dedicated 256kb body parser
  // is neither capped below 256kb nor bypassed by an earlier global JSON parser.
  app.use(
    "/api/resumes",
    createResumeBuilderRouter({
      ResumeModel: resumeModel,
      authMiddleware,
    })
  );

  app.use(express.json());

  app.use("/api/auth", authRouter || authRoutes);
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

    if (
      err.type === "entity.too.large" ||
      err.status === 413 ||
      err.statusCode === 413
    ) {
      return res.status(413).json({
        success: false,
        code: "PAYLOAD_TOO_LARGE",
        message: "Request payload exceeds the maximum allowed size.",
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
