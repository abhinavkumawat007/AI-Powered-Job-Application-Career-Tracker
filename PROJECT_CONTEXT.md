# PROJECT_CONTEXT.md — CareerAI Architecture & Technical Decisions

## 1. Overview
CareerAI is an AI-powered job application tracking and career management workspace built with React, Vite, Tailwind CSS, Express.js, and MongoDB.

## 2. Technology Stack
- **Frontend**: React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, Axios, Lucide React, Recharts.
- **Backend**: Node.js, Express 5, Mongoose 9, JWT (`jsonwebtoken`), `bcryptjs`, Multer, `pdf-parse` (`PDFParse` v2).
- **AI Providers**: `@google/genai` (Gemini) and `groq-sdk` (Groq), orchestrated via `server/src/services/ai/aiService.js`.

## 3. Frontend Architecture (`client/src/`)
- **Entry & Contexts**:
  - `main.jsx`: Wraps `App` in `ThemeProvider` (`careerai-theme` in `localStorage`) and `ResumeProvider` (holds active session PDF file and latest analysis).
  - `services/api.js`: Centralized Axios client (`VITE_API_URL || "http://localhost:5001"`), JWT interceptor, `401` session reset, safe storage helpers.
  - `lib/safeRender.js`: Normalizes untrusted/partial AI objects into safe display strings (`toDisplayText`, `toStringList`, `normalizeSkillEvidenceList`).
  - `lib/assessmentAdapters.js` & `lib/clipboard.js`: Type-safe normalizers for `atsCompatibility`, `resumeQuality`, `jobMatchAssessment`, browser IANA `getBrowserTimezone()`, PII-free versioned `localStorage` summaries, and accessible copy helpers.
  - `components/assessment/`: Reusable accessible UI primitives (`StatusBadge`, `AssessmentScoreCard`, `AssessmentBreakdown`, `CriterionEvidenceList`, `AssessmentLimitations`, `RequirementGroupCard`, `EligibilityStatusCard`, `AIFeedbackPanel`).
- **Layout & Navigation**:
  - `routes/ProtectedRoute.jsx`: Guards authenticated routes.
  - `routes/navigation.js`: Grouped sidebar & header metadata (`WORKSPACE`, `RESUME STUDIO`, `CAREER INTELLIGENCE`, `ACCOUNT`).
  - `layouts/AppLayout.jsx`: Sticky desktop sidebar (`careerai-sidebar-collapsed`), mobile slide-over drawer, sticky `Header` with `ThemeSwitcher`, and `ErrorBoundary` wrapping `<Outlet />`.
- **Pages**:
  - Public: `Landing.jsx`, `Login.jsx`, `Register.jsx`.
  - Authenticated: `Dashboard.jsx`, `Applications.jsx`, `ResumeAnalyzer.jsx`, `JobMatcher.jsx`, `AICareer.jsx`, `Profile.jsx`, `Settings.jsx`.
  - Planned Placeholders: `ResumeBuilder.jsx` (schema in `lib/resumeTemplateSchema.js`), `ComingSoon.jsx` (`/skill-gap`, `/career-journey`).

## 4. Backend Architecture (`server/src/`)
- **Models**: `User.js`, `Application.js`.
- **Routes & Controllers**:
  - `/api/auth` (`authRoutes.js` / `authController.js`): Register, login, profile get/update, change password.
  - `/api/applications` (`applicationRoutes.js` / `applicationController.js`): Application CRUD scoped to `req.user._id`.
  - `/api/resume` (`resumeRoutes.js` / `resumeController.js`):
    - `POST /api/resume/analyze` (supports `?mode=deterministic` for fast progressive Step 1 + full mode for backward compatibility).
    - `POST /api/resume/feedback` (Step 2 AI qualitative feedback + deterministic fallback).
  - `/api/job-match` (`jobMatchRoutes.js` / `jobMatchController.js`):
    - `POST /api/job-match/match` (supports `?mode=deterministic` for progressive Step 1 + full mode).
    - `POST /api/job-match/feedback` (Step 2 AI assessment, keyword gaps, recommendations + fallback).
  - `/api/resume-improve/improve` (`resumeImproveController.js`): Cloud AI bullet/section rewriting via `aiService.js`.
  - `/api/ai/career` (`aiController.js`): Personalized career advice using user's `Application` records via `aiService.js`.
- **Shared Utilities & AI Services**:
  - `utils/skillUtils.js`: Canonical skill dictionary, word-boundary matcher, deduplication, and resume evidence extraction.
  - `services/ai/aiService.js`: Configurable `AI_PROVIDER_PRIORITY` (default `groq,gemini`), `AI_PROVIDER_TIMEOUT_MS` (default `8000`), `AI_TOTAL_DEADLINE_MS` (default `15000`), `AI_COOLDOWN_MS` (default `30000`), `AbortController` + `Promise.race` late-response guard, JSON fence stripping, object-to-string coercion, and sanitized latency logging.
  - `services/ai/geminiService.js`: Optional per-call `responseSchema`, `retryOptions: { attempts: 1 }`, `GEMINI_MODEL` override (`gemini-3.1-flash-lite` default).
  - `services/ai/groqService.js`: `maxRetries: 0`, `GROQ_MODEL` override (`openai/gpt-oss-120b` default), bounded timeout.
  - `services/ai/fallbackService.js`: Deterministic fallback generators for Job Matcher and Resume Analyzer.

## 5. Environment Variables (`server/.env` & `client/.env`)
- Server required: `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `GROQ_API_KEY`.
- Server optional: `PORT` (recommended `5001` on macOS where `5000` is used by Control Center), `AI_PROVIDER_PRIORITY`, `AI_PROVIDER_TIMEOUT_MS`, `AI_TOTAL_DEADLINE_MS`, `GEMINI_MODEL`, `GROQ_MODEL`.
- Client optional: `VITE_API_URL` (defaults to `http://localhost:5001`).


## Phase 1.2.8 Architecture & Calibration Updates (v1.1.0 Engines)
- **Scoring Engines (v1.1.0)**:
  - `server/src/services/ats/atsCompatibilityConfig.js` (`ats-compatibility-v1.1.0`): Unicode separator normalization, country-aware phone extraction (`+91-XXXXXXXXXX`, grouped, international, header plain 10-digit Indian numbers), and conventional optional section heading support (`languages`, `volunteer`, `coursework`, `training`, `awards/honors`, `research` separate from `projects`).
  - `server/src/services/resumeQuality/resumeQualityConfig.js` (`resume-quality-v1.1.0`): 6-tier calibrated skill evidence hierarchy (`0.0 / 0.3 / 0.6 / 0.7 / 0.85 / 1.0`) with mutually exclusive bucket reconciliation, line-wrapped ML/testing metrics (`R²`, `RMSE`, `MAE`, automated tests), bare-buzzword depth guards, and `Tech stack:` exemptions for keyword-stuffing detection with privacy-safe triggering excerpts.
  - `server/src/services/jobMatch/jobMatchConfig.js` (`job-match-v1.1.0`): Markdown/parenthetical/inline JD heading normalization for accurate Required vs Preferred classification, and shared 6-tier skill evidence weights (`1.0 / 0.85 / 0.7 / 0.6 / 0.3 / 0.0`).
- **AI Grounding & Frontend UI**:
  - Selected-text-only Resume Content Improvement default (`includeFullContext: false` unless explicitly checked), deterministic post-generation contradiction filters (`aiGroundingUtils.js`), and structured candidate-reported resume evidence context (`resumeController.js`).
  - Safe pure-React markdown rendering (`client/src/components/common/SafeMarkdown.jsx`) in `AICareer.jsx`, human-readable criterion labels & compact expandable evidence cards in `ResumeAnalyzer.jsx` / `JobMatcher.jsx`, `"Assessment Complete"` status badge differentiation, and independent `ATS Compatibility` / `Resume Quality` summary display on `Dashboard.jsx` & `AIInsights.jsx`.


## Phase 1.2.8A — Score Transparency & Hyperlink Grounding Updates
- **Shared Score Transparency (`server/src/utils/scoreTransparencyUtils.js`)**:
  - Computes invariant-validated score ranges across `atsCompatibilityEngine.js`, `resumeQualityEngine.js`, and `jobMatchEngine.js` (`0 <= E <= A <= W`, `lowerBound = 100*E/W`, `upperBound = 100*(E+U)/W`, `coverage = 100*A/W`).
  - Uses outward rounding for non-exact ranges so near-equal fractional scores (e.g., `99.6/100`) never collapse into misleading `100` or `100–100` displays, while exposing `isBetaHeuristic`, `confirmedEarnedPoints`, and `unverifiedWeight` additively.
- **Hyperlink Extraction & Server-Authenticated Grounding**:
  - Extended `contactExtractorService.js` and `pdfExtractionService.js` (`pdf-parse` v2.4.5 `getInfo({ parsePageInfo: true })`) to classify LinkedIn profiles, GitHub profiles, GitHub/other repositories, certification links, personal portfolios, `mailto:` emails, and other URLs separately, deduplicate visible + annotation-only URLs without losing visibility origin, and reject dangerous schemes (`javascript:`, `data:`, `file:`) before normalization.
  - Added HMAC-signed `structuredFactsToken` (`server/src/utils/structuredFactsUtils.js`) bound to `userId` and SHA-256 resume text hash across `resumeController.js` and `jobMatchController.js` so initial feedback, progressive loading, and retries preserve recovered PDF annotation link facts safely without trusting raw client payloads.
- **Frontend UI & Parse Readiness Naming**:
  - Renamed user-facing ATS Compatibility display to **Parse Readiness (Beta)** across `ResumeAnalyzer.jsx`, `Dashboard.jsx`, and `AIInsights.jsx`, updated `AssessmentScoreCard.jsx` and `assessmentAdapters.js` to show score ranges vs exact scores consistently across all three assessments without averaging or converting older unranged cached scores into exact scores.
