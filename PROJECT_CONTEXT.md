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
- Server optional: `PORT` (recommended `5001` on macOS where `5000` is used by Control Center), `CORS_ALLOWED_ORIGINS` (comma-separated HTTP/HTTPS browser origins, e.g., `https://app.example.com,https://staging.example.com`; required in production, narrow Vite `5173`/`5174` defaults in development), `AI_PROVIDER_PRIORITY`, `AI_PROVIDER_TIMEOUT_MS`, `AI_TOTAL_DEADLINE_MS`, `GEMINI_MODEL`, `GROQ_MODEL`.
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


## Phase 1.2.8B — Advanced PDF Parsing & Parse Readiness Architecture (`ats-compatibility-v1.4.0`)
- **Single-Instance PDF.js Geometry & Operator Inspection (`server/src/services/ats/pdfExtractionService.js`)**:
  - Reuses the single `PDFParse` instance via `await parser.load()` (accessing `pdfjs-dist@5.4.296` `page.getTextContent()` and `page.getOperatorList()` with `finally { await parser.destroy(); }`), extracting viewport-transformed text coordinates (`viewport.transform * item.transform`), ascent/descent, page rotation, and page type classification (`text`, `short_text`, `blank`, `image_only`, `vector_outlined`, `unknown`) with explicit bounds (`MAX_LAYOUT_SCAN_PAGES = 10`, `MAX_TEXT_ITEMS_PER_PAGE = 6000`, `MAX_TOTAL_TEXT_ITEMS = 30000`) and zero persistent storage or PII logging.
- **Coordinate Layout & Structured Field Engines (`layoutAssessmentService.js`, `fieldAssociationService.js`, `atsCompatibilityEngine.js`)**:
  - `layoutAssessmentService.js` performs baseline/superscript line grouping, running header/footer detection, coordinate-split word continuity analysis, stream-adjacency column/table reading-order verification, bounded sweep-line text overlap detection (`MAX_OVERLAP_COMPARISONS = 80000`), and boundary/inversion integrity checks (`lay_visual_alignment`, labeled `"Text Positioning & Boundary Integrity"` in `client/src/lib/assessmentAdapters.js`).
  - `fieldAssociationService.js` pairs Education/Experience/Project/Certification entries with right-aligned and adjacent-line dates, multiline titles, expected graduation markers, and cross-entry boundary ambiguity warnings while preserving raw extraction order for downstream Resume Quality and Job Match engines.


## Phase 1.2.8C — Focused Security, Eligibility & Calibration Updates (`v1.4.x` Engines)
- **Application Security & CORS (`server/src/controllers/applicationController.js`, `server/src/config/corsConfig.js`, `server/src/app.js`, `client/src/lib/applicationPayload.js`)**:
  - Added strict allowlist payload validation, `$`-operator/protected-field/nested-object/impossible-calendar-date rejection, strict 24-hex ObjectId checks, explicit `{ $set }` updates, and shared client sanitizer across `Applications.jsx`, `ApplicationModal.jsx`, and `SaveApplicationModal.jsx`.
  - Moved Express app creation to `createApp()` (`app.js`) with environment-driven `CORS_ALLOWED_ORIGINS` strict origin validation (allowing `Content-Type`, `Authorization`, `x-timezone` headers with `credentials: true` and fail-closed production defaults).
- **Deterministic Engine Calibrations (`ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`, `job-match-v1.4.0`)**:
  - `scoreTransparencyUtils.js`: Strictly rejects non-finite or non-numeric inputs (`null`, booleans, arrays, strings, objects) before invariant math and preserves `null` totals cleanly in `assessmentAdapters.js` / `AssessmentScoreCard.jsx`.
  - `qualificationMatcher.js` & `eligibilityAssessment.js`: Evaluates each candidate degree entry separately, enforcing discipline mismatch eligibility, separating generic STEM/mechanical branches from CS unless `"related field"` is stated, and leaving ambiguous/omitted fields as `Insufficient evidence`.
  - `skillEvidenceAssessment.js` & `technicalSkillMatcher.js`: Splits skill clauses cleanly across sentence boundaries without breaking `.js` skill tokens, numbers, or abbreviations, eliminating unlinked keyword-stuffing credit (`BUG-39`).
  - `jobRequirementParser.js`, `jobMatchEngine.js` & `JobMatcher.jsx`: Added conservative full-stack, auth/RBAC, database operations, and maintenance/bug-fix verb-object responsibility checks plus additive `requiredSkillsSummary` distinguishing group presence from weighted technical evidence.


## Phase 1.2.8D — Final Acceptance, Session Isolation, Auth Hardening & CI Readiness
- **Cross-User Session Isolation (`client/src/services/api.js`, `ResumeContext.jsx`, `AppLayout.jsx`, `Sidebar.jsx`, `Dashboard.jsx`, `ResumeAnalyzer.jsx`, `JobMatcher.jsx`, `AICareer.jsx`)**:
  - `api.js` emits lifecycle session change events on explicit logout, HTTP `401` expiration, and account switches (`setAuthSession` / `clearAuthStorage`); `ResumeContext.jsx` tracks a monotonic `sessionEpoch` and `registerAbortCallback` hook so async `ResumeAnalyzer`, `JobMatcher`, and `AICareer` operations abort cleanly and ignore late responses across session switches.
  - `AppLayout.jsx` keys `ErrorBoundary` and `<Outlet />` by `sessionEpoch`; `Dashboard.jsx` namespaces dismissed career notifications per user (`dismissedCareerNotifications_<userId>`) while keeping theme/sidebar preferences intact.
- **Auth Validation & Log Hygiene (`server/src/controllers/authController.js`)**:
  - Rejects non-string/nested-object/array auth inputs (`400`), preserves un-trimmed password checks while normalizing emails, enforces `>= 6` characters and `<= 72` UTF-8 bytes (bcrypt ceiling) consistently on `register` and `changePassword`, returns unified `"Invalid email or password"` (`401`) on failed logins, and logs only sanitized `error?.name` / `error?.code` metadata.
- **Repository Hygiene & CI (`.gitignore`, `server/.env.example`, `client/.env.example`, `.github/workflows/ci.yml`, `README.md`)**:
  - Preserved scoring engine freeze (`ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`, `job-match-v1.4.0`), added placeholder `.env.example` templates with `!.env.example` in `.gitignore`, added non-destructive Node 22 GitHub Actions CI (`contents: read`), and documented portfolio overview and verified metrics in `README.md`.


## Phase 2.1 — Resume Builder Architecture, Schema & API Foundation (`feature/resume-builder`)
- **Database Model & Template Config (`server/src/models/Resume.js`, `server/src/config/resumeTemplateConfig.js`)**:
  - Added explicit non-`Mixed` Mongoose `Resume` schema (`schemaVersion: "resume-builder-v1"`, `revision: 1`, `strict: "throw"`, `{ _id: false }` on nested entries, deterministic unshared default factories, and `{ user: 1, updatedAt: -1, _id: -1 }` compound index).
  - Locked initial template policy to single black-on-white ATS template (`ats-single-column-v1`), default `pageSize: "A4"` (`LETTER` optional), `fontFamily: "helvetica"`, `accentColor: "#000000"`, bounded numeric spacing/fontSize (`9.5..12`, `1.0..1.6`, `6..24`), and `marginPreset` (`compact | normal | spacious`).
- **Validation, Concurrency & API (`server/src/utils/resumeBuilderValidator.js`, `server/src/services/resumeBuilderService.js`, `server/src/controllers/resumeBuilderController.js`, `server/src/routes/resumeBuilderRoutes.js`, `server/src/app.js`)**:
  - Implemented protected `/api/resumes` endpoints (`POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`) with a route-scoped `express.json({ limit: "256kb" })` parser mounted before global `express.json()` and explicit `413 PAYLOAD_TOO_LARGE` handling.
  - Enforced stable application-level entry IDs (`3–64` chars, duplicate/reserved collision rejection), valid partial dates (`YYYY`, `YYYY-MM`, `MM/YYYY`, `Month YYYY`, `Present`, `Expected ...`) + `currentlyWorking`/`currentlyStudying` consistency, section metadata reconciliation (`order`, `hiddenSections`, `customTitles`), safe HTTP/HTTPS URL checks (no embedded credentials, no auto-fetching), plain-text programming syntax preservation, and atomic optimistic concurrency (`baseRevision` -> `{ _id, user, revision }` CAS write returning `409 REVISION_CONFLICT` on stale edits and `404` on cross-user access).


## Phase 2.2 — Interactive Resume Editor (`feature/resume-builder`)
- **Data Router Migration & Navigation (`client/src/App.jsx`, `client/src/routes/navigation.js`)**:
  - Upgraded `App.jsx` from `<BrowserRouter><Routes>` to React Router v7 `createBrowserRouter(createRoutesFromElements(...))` + `<RouterProvider />` enabling `useBlocker` unsaved-changes route protection while preserving all routes, `ProtectedRoute`, `AppLayout`, and `sessionEpoch` resets; updated `/resume-builder` badge to `"Beta"`.
- **Schema Alignment, Validation & State Architecture (`client/src/lib/resumeTemplateSchema.js`, `resumeBuilderValidation.js`, `resumeEditorState.js`, `client/src/services/resumeBuilderApi.js`)**:
  - Aligned `resumeTemplateSchema.js` to `resume-builder-v1` (preserving single fixed `ats-single-column-v1` policy, zero auto-copied profile data).
  - Enforced UTF-8 `TextEncoder` 256 KB byte limits on both complete drafts and minimal diff `PATCH` payloads, partial date/flag checks, safe HTTP/HTTPS URLs, section metadata syncing, 3-way mid-save edit reconciliation by stable entry ID (`reconcileSaveSuccess`), synchronous in-flight save guards, and `HTTP 409 REVISION_CONFLICT` + uncertain network failure recovery.
- **Modular Editor Workspace (`client/src/pages/ResumeBuilder.jsx`, `client/src/components/resumeBuilder/*`)**:
  - Built saved-drafts selector (pagination Load More, Create Empty Draft, Open, Delete confirmation, loading/empty/error states), sticky toolbar with Save status/revision pills, accessible section navigation (fixed Personal Info + Move Up/Down + Hide/Restore + Add Custom Section), modular editors for all 10 resume sections, `SectionSettingsModal`, `UnsavedChangesDialog`, `RevisionConflictModal` (confirm-to-discard), `ConfirmDeleteModal`, and strict `AUTH_SESSION_EVENT` + `sessionEpoch` + request-ID isolation.


## Phase 2.3 — Real-Time Resume Preview (`feature/resume-builder`)
- **Pure View-Model Layer (`client/src/lib/resumePreviewModel.js`)**:
  - Zero-DOM/zero-React transformation converting editable `state.draft` directly into ordered, escaped monochrome single-column sections (`ats-single-column-v1`) honoring `sectionMeta.order`, `hiddenSections`, `customTitles`, repeatable entry orders, partial date formatting, link sanitization (`http:`/`https:` only, rejecting unsafe schemes & embedded credentials), and preserving populated entries with empty headings without mutating source drafts.
  - Exports consistent `pt`/`px` physical page specs (`A4`: `595.28×841.89pt` / `794×1123px`; `LETTER`: `612×792pt` / `816×1056px`), margin presets, and `calculateEstimatedPageCount` (dividing unscaled document content flow height by usable printable page height after top/bottom margins).
- **Monochrome Presentation & Responsive Split Workspace (`client/src/components/resumePreview/*`, `ResumeEditorToolbar.jsx`, `ResumeSectionNav.jsx`, `ResumeBuilder.jsx`)**:
  - Implemented `ResumePreviewPanel`, `ResumePreviewToolbar`, `ResumeDocument`, `ResumeHeader`, `ResumeSection`, `ResumeEntry`, and `ResumeBulletList` rendering black `#000000` text on white `#ffffff` paper across both Light and Dark app themes with `Fit`, `75%`, `100%`, and `125%` zoom controls and `ResizeObserver` fit-to-width scaling.
  - Added `ResizeObserver` workspace-width responsive mode switching (`Editor` | `Split` | `Preview`) accounting for global sidebar collapse/expand, auto-collapsing vertical section navigation on tighter Split viewports (`< 1240px`), and defaulting to `Editor` mode below `900px` workspace width without altering `draft` or `dirty` state.


## Phase 2.4 — Fixed Template and Design Customization (`feature/resume-builder`)
- **Single Monochrome Template Customization (`client/src/lib/resumeTemplateSchema.js`, `resumeBuilderValidation.js`, `DesignSettingsDrawer.jsx`)**:
  - Connected `state.draft.templateSettings` (`pageSize: A4 | LETTER`, locked `fontFamily: "helvetica"`, `fontSize: 9.5–12 pt`, `lineSpacing: 1.0–1.6`, `sectionSpacing: 6–24 pt`, `marginPreset: compact | normal | spacious`, locked `#000000` black-on-white) to `DesignSettingsDrawer.jsx` (non-modal on `lg+` desktop, modal with backdrop & `View Preview` footer on `< lg` mobile, focus restoration on close/`Esc`).
  - Added `Compact`, `Balanced`, and `Spacious` formatting presets (with derived `Custom` badge, preserving `pageSize` & resume content without storing extra metadata), confirmed `Reset Formatting to Defaults` (restoring `A4`), and formatting-only `Undo` invalidated on subsequent formatting changes, resume switches, or session reset.
- **Partial Persistence, Per-Key Reconciliation & UI Polish (`client/src/lib/resumeEditorState.js`, `resumePreviewModel.js`, `ResumePreviewPanel.jsx`, `ResumeEditorToolbar.jsx`, `ResumeSectionNav.jsx`, `ResumeHeader.jsx`, `ResumePreviewToolbar.jsx`, `ResumeBuilder.jsx`)**:
  - Updated `buildResumePatchPayload` to send only changed `templateSettings` keys and `reconcileSaveSuccess` to merge `templateSettings` per-key against `submittedSnapshot`.
  - Removed the `0.32` Fit zoom floor via pure `computeFitScale(availableWidthPx, pageWidthPx)` (with `window.resize` + `ResizeObserver` sync), replaced clipped mobile horizontal section tabs with `#mobile-section-select`, streamlined `ResumeEditorToolbar` (`v{revision}` subtle text), removed wrapped `|` separators in `ResumeHeader`, and cleaned preview caption text.


## Phase 2.5 — Text-Selectable PDF Export (`feature/resume-builder`)
- **Lazy Pure-Client PDF Engine (`client/src/lib/resumePdfFonts.js`, `resumePdfLayout.js`, `resumePdfExport.js`)**:
  - Uses `pdfkit@^0.21.0` (MIT) and locally bundled SIL OFL-1.1 Liberation Sans (`Regular`, `Bold`, `Italic`, `BoldItalic`) loaded strictly on export click (`font: null`, `autoFirstPage: false`, `lineBreak: false`) so non-exporting users pay zero runtime PDF payload overhead.
  - Consumes `buildResumePreviewModel` unchanged (`A4` `595.28×841.89 pt`, `LETTER` `612×792 pt`, `27/36/48 pt` margins, `9.5–12 pt` font sizes, `1.0–1.6` line spacing, `#000000` ink, section order/visibility/custom titles, header & entry `/Annots` hyperlinks).
  - Performs grapheme-safe wrapping (`Intl.Segmenter`), shared keep-with-next heading + first-entry height guards, multi-page splitting without auto-shrinking font sizes, and separate rendering-limitation (`getRenderingLimitationForCodePoint`) + per-style font-face (`regular`, `bold`, `italic`, `boldItalic`) validation that blocks visible unsupported characters without blocking hidden sections.
- **Snapshot Download & Cross-Stack CI (`client/src/lib/resumePdfDownload.js`, `ResumeEditorToolbar.jsx`, `ResumeBuilder.jsx`, `.github/workflows/ci.yml`, `tests/integration/phase2_5_pdf_roundtrip.test.js`)**:
  - Added **Download PDF** action exporting immutable unsaved/saved snapshots without triggering backend writes, sanitizing filenames (`buildSafePdfFilename`), revoking temporary Object URLs, and aborting stale exports on logout, session expiry, resume switch, or unmount; separated cross-stack PDF round-trip integration into its own CI job (`pdf_integration`).


## Phase 2.6 — AI-Assisted Resume Content Improvement (`feature/resume-builder`)
- **Backend Endpoint, Actions & Strict Grounding (`server/src/controllers/resumeImproveController.js`, `server/src/utils/aiGroundingUtils.js`)**:
  - Reuses `POST /api/resume-improve/improve` and `aiService.js` (`groq,gemini`, bounded per-provider/deadline timeouts, cooldowns, HTTP `503` on all-provider failure without fabricating rewrites) while preserving `ResumeAnalyzer.jsx` backward compatibility.
  - Added `ALLOWED_IMPROVE_ACTIONS` (`improve_wording`, `make_concise`, `correct_grammar`, `professional_tone`) and server-authoritative `BUILDER_FIELD_LIMITS` (`summary`: 3000, `experience_bullet`: 500, `project_bullet`: 500, `achievement`: 400, `custom_description`: 1000, `custom_bullet`: 500) ignoring client `maxLength` overrides, rejecting unsupported fields/actions/unconsented context with HTTP `400`, and suppressing raw `error?.message` in error logs.
  - Extended `aiGroundingUtils.js` (`extractSourceNumberUnits`, `findFabricatedNonNumericClaims`, `hasUnresolvedPlaceholders`, `containsUnsafeMarkup`) so unit mutations (`15ms` -> `15%`), invented non-numeric claims, HTML/script markup (preserving `Array<T>`, `C++`, `C#`, `<=`, `>=`), and unresolved `[verified ...]` placeholders flag `canApplySafely: false` alongside separated `followUpQuestions` and non-truncated `exceedsMaxLength` alerts.
- **Selected-Text-Only Editor Integration & Stable Targeting (`client/src/lib/resumeAiImprove.js`, `client/src/lib/resumeEditorState.js`, `AiImproveModal.jsx`, `SummaryEditor.jsx`, `RepeatableEntrySection.jsx`, `SimpleEntryListEditor.jsx`, `CustomSectionsEditor.jsx`, `ResumeBuilder.jsx`)**:
  - Triggers appear strictly on the 6 supported text fields (`PersonalInfo`, `TechnicalSkills`, `Education`, `Certifications`, `Languages`, URLs, grades, and dates remain non-AI). `includeContext` defaults `false`; toggling opt-in discloses exact bounded entry metadata (`formatSharedContextPreview`) with zero PII or hidden sections.
  - Tracks editor-only `state.bulletKeys` outside persisted drafts (`resume-builder-v1`), detects stale target edits/deletions/draft switches (`applyAiSuggestionToDraft`), provides explicit Apply-before-mutation + preview sync (zero automatic DB writes) + targeted single-field `Undo` (`undoAiSuggestionInDraft`) that refuses to overwrite newer manual edits.


## Phase 2.7 — Integration with Existing Scoring Engines (`feature/resume-builder`)
- **In-Memory PDF Assessment & Caching (`client/src/lib/resumeBuilderAssessment.js`)**:
  - Reuses `generateResumePdfBytes` (`buildResumePreviewModel`) purely in memory to feed existing backend deterministic endpoints (`POST /api/resume/analyze?mode=deterministic`, `POST /api/job-match/match?mode=deterministic`) without triggering downloads, changing scoring engines (`ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`, `job-match-v1.4.0`), or saving drafts to MongoDB.
  - Computes collision-resistant SHA-256 canonical fingerprints over visible rendered content and export settings (ignoring `revision`, `updatedAt`, zoom, view mode, `bulletKeys`, and edits inside hidden sections), tracks normalized JD fingerprints and calendar-day rollover (`getAssessmentFreshness`), and bounds an in-memory PDF byte cache (`createPdfByteCache`) to the active `(sessionEpoch, resumeId, draftFingerprint)` with `5 MB` upload validation.
- **Consent-First Assessment Drawer & Workspace Navigation (`client/src/components/resumeBuilder/ResumeAnalysisDrawer.jsx`, `ResumeEditorToolbar.jsx`, `ResumeBuilder.jsx`)**:
  - Displays independent **Parse Readiness (Beta)**, **Resume Quality (Beta)**, and JD-gated **Job Match Relevance (Beta)** (`EligibilityStatusCard`, `RequirementGroupCard`, `AssessmentScoreCard`, `AssessmentBreakdown`, `CriterionEvidenceList`, `AssessmentLimitations`) plus explicit optional AI qualitative commentary (`AIFeedbackPanel`, disabled while outdated).
  - Keeps assessment state strictly in memory per `(sessionEpoch, resumeId)` (never polluting `ResumeContext.lastAnalysis` or Dashboard storage), aborts superseded requests on session/resume switches or unmount, labels in-flight edits as **Outdated**, and connects reliable criteria conservatively to visible editable sections without guessing or modifying content automatically.

## Phase 2.8 — Existing Resume Import (`feature/resume-builder`)
- **Deterministic PDF Import Pipeline (`server/src/services/resumeImport/resumeImportService.js`, `server/src/controllers/resumeImportController.js`, `POST /api/resumes/import/preview`)**:
  - Extracts text-based PDFs up to 5 MB (OCR/DOCX/AI-assisted `/import/assist` intentionally deferred; works cleanly with zero Groq/Gemini credentials) via existing `pdfExtractionService.js`, coordinate line reconstruction (`reconstructCoordinatePageLines`), heading/contact/date/field utilities (`contactExtractorService.js`, `layoutAssessmentService.js`, `sectionParserService.js`, `fieldAssociationService.js`, `dateRecognitionService.js`), and `resume-builder-v1` schema normalization.
  - Accounts for every extracted source block (`mapped`, `ambiguous`, `unmapped`, `excludedNonContent`, `unreadablePages`) plus unassociated links; keeps multi-column bands separate from right-aligned dates/tables; separates repo links from personal GitHub profiles; preserves explicit-only `employmentType`/`proficiency`; overflows >5 custom sections into `unmappedBlocks`; exposes full schema `validationIssues` and non-blocking PDF export script warnings (`detectUnsupportedExportScripts`).
- **Atomic Idempotent Draft Creation & Review Modal (`POST /api/resumes`, `client/src/lib/resumeImportState.js`, `client/src/components/resumeBuilder/ResumeImportModal.jsx`)**:
  - `POST /api/resumes` supports optional `Idempotency-Key` (`^[A-Za-z0-9_-]{8,80}$`, CORS-allowed) scoped per `{ user, importIdempotencyKey }` with canonical SHA-256 payload hashing (`200 idempotentReplay: true` on matching retry, `409 IDEMPOTENCY_KEY_CONFLICT` on payload mismatch, backward-compatible `201` when omitted).
  - `ResumeImportModal` launched from `ResumeDraftList` reuses existing section editors with zero AI triggers inside import review, supports live unmapped Assign/Copy/Discard actions and explicit partial/unmapped review acknowledgements, preserves `sessionEpoch`/`AbortController` isolation, and opens the confirmed resume cleanly in the editor without polluting `ResumeContext` or Dashboard storage.

## Phase 2.9 — Saved Resume Management, Duplication and Autosave (`feature/resume-builder`)
- **Backend Search, Allowlisted Sorting, Metadata Projection & Independent Duplication (`server/src/utils/resumeBuilderValidator.js`, `server/src/services/resumeBuilderService.js`, `server/src/controllers/resumeBuilderController.js`, `POST /api/resumes/:id/duplicate`)**:
  - `GET /api/resumes` supports bounded `search` (`<= 100` chars, regex-metacharacter escaped, matched across all owned resumes before pagination) and allowlisted `sort` (`updated_desc`, `updated_asc`, `created_desc`, `created_asc`, `title_asc`, `title_desc` with case-insensitive collation and `_id` tie-breakers) while keeping list payloads metadata-only.
  - `POST /api/resumes/:id/duplicate` enforces strict `:id` + ownership (`404`) + optional `expectedRevision` (`409 REVISION_CONFLICT`), creates an unshared validated copy preserving hidden sections and document-local nested entry IDs while resetting root `_id`/`revision: 1`/timestamps and omitting source idempotency keys, and enforces atomic `Idempotency-Key` replay even after source edits or deletions (`409 IDEMPOTENCY_KEY_CONFLICT` on mismatched payloads).
- **Autosave Coordinator, Manual Save Coordination, Uncertain-Outcome Recovery & List UI (`client/src/lib/resumeAutosave.js`, `ResumeDraftList.jsx`, `ResumeEditorToolbar.jsx`, `EditorDialogs.jsx`, `ResumeBuilder.jsx`)**:
  - `ResumeDraftList` integrates debounced search, sorting, **Rename** (`PATCH` with `baseRevision`), **Duplicate**, on-demand **Quick PDF Download**, and **Delete** with confirmation without eager PDF generation.
  - Editor integrates a single-flight `1500ms` debounced autosave coordinator reusing `performSave()`, user-scoped boolean **Autosave On/Off** persistence, saved-vs-unsaved `DuplicateChoiceModal`, live non-focus-jumping validation pauses, `409` conflict gating (`Keep Local Draft` keeps autosave paused), `404` remote-delete preservation (`Save Local Draft as New Resume`), `analyzeUncertainServerState` read-only server comparison before retries, offline/navigation safety, `sessionEpoch` timer cleanup, and an 8-state accessible save status toolbar (`Saved`, `Unsaved changes`, `Saving`, `Autosave paused`, `Offline`, `Save failed`, `Save status unconfirmed`, `Revision conflict`).

## Phase 2.10 — Final Testing and Acceptance (`feature/resume-builder`)
- **CI & Live MongoDB Test Isolation (`.github/workflows/ci.yml`, `server/tests/mongodb/phase2_10_mongodb.test.js`, `server/package.json` `test:mongo`)**:
  - Extracted live MongoDB concurrency/idempotency tests out of standalone `server/tests/` so `cd server && npm test` runs `118/118` cleanly with zero skips, while `npm run test:mongo` (`mongodb_integration` job with `mongo:7` service in CI) verifies readiness ping, `{ user: 1, importIdempotencyKey: 1 }` & list compound indexes, concurrent atomic import/duplication idempotency, real concurrent `PATCH` conflicts, cross-user `404` isolation, and fixture cleanup.
- **Security Audit, 8-Layout Import Evaluation & QA Fixes (`server/tests/phase2_10_security_audit.test.js`, `tests/integration/phase2_10_acceptance.test.js`)**:
  - Fixed two importer defects caught during 8-layout independent PDF QA in `resumeImportService.js`: strip residual empty date brackets (`( )`/`[ ]`) left on roles after date extraction, and track consumed section block IDs across repeated entries per section (`consumedEduIds`/`consumedExpIds`/`consumedProjIds`/`consumedCertIds`) so wrapped lines across entries with similar text are not falsely duplicated into `unmappedBlocks`.
  - Clean-install CI verified under both local `Node v26.15.0` and target CI `Node v22.14.0`, plus `npm audit --omit=dev` (`0` production vulnerabilities in `server` and `client`), full Phase 1+2 Chrome CDP telemetry (`1440px`/`768px`/`390px`), and synchronized `README.md` documentation.

## Authentication System Upgrade (`feature/auth-upgrade`)
- **Database Schema & Non-Verifying Migration (`server/src/models/User.js`, `server/scripts/migrateAuthUsers.js`)**:
  - Extended `User` additively with optional local `password` (`required` only when `hasLocalPassword !== false`), partial-unique `googleSub` index (`partialFilterExpression: { googleSub: { $type: "string" } }`), tri-state `emailVerified` (`true`, `false`, or `undefined` mapped to `verificationStatus: "unknown"` for legacy accounts), `tokenVersion` (`0`, incremented on password reset/change and credentialed claim), SHA-256 verification/reset token hashes + expiries, `emailVerificationLastSentAt` / `passwordResetLastSentAt` cooldowns, and `emailVerificationClaimRequired`.
  - `migrateAuthUsers.js` backfills structural defaults (`tokenVersion: 0`, `hasLocalPassword`) only and never marks legacy `emailVerified` addresses as verified without verification proof.
- **Google Sign-In, Email Verification, Recovery & Rate Limiting (`server/src/services/googleAuthService.js`, `emailService.js`, `authRateLimiter.js`, `authController.js`, `authRoutes.js`, `authMiddleware.js`, `app.js`)**:
  - Added `/api/auth/google` (Google Identity Services ID-token verification anchored on `googleSub`, blocking silent email auto-linking), `/api/auth/link-google` (authenticated + current password confirmation), `/api/auth/set-password` (for Google-only accounts, gated on fresh Google `iat` <= 300s or email link), `/api/auth/verify-email` (atomic single-use SHA-256 token requiring signup password confirmation or fresh password setup to block pre-account hijacking), `/api/auth/resend-verification` (generic response + 60s cooldown), `/api/auth/send-verification` (authenticated legacy confirmation), `/api/auth/forgot-password` (generic response + 60s cooldown), and `/api/auth/reset-password` (single-use reset + `tokenVersion` bump, zero auto-login).
  - Protected auth routes with `express-rate-limit` (IP + email/user keys, `TRUST_PROXY` configurable in `app.js`) and `Cache-Control: no-store`; `protect` checks `tokenVersion` and rejects `emailVerified === false`.
- **Frontend Auth UI & Settings Integration (`client/src/components/auth/*`, `Login.jsx`, `Register.jsx`, `VerifyEmail.jsx`, `ForgotPassword.jsx`, `ResetPassword.jsx`, `Settings.jsx`, `api.js`, `index.html`, `authValidation.js`)**:
  - Implemented Light/Dark/System theme-aware `AuthLayout`, official GIS `GoogleSignInButton`, accessible `PasswordField` with 6-char / 72-byte guidance, `VerificationPendingCard`, manual credential-confirmed `VerifyEmail` (`window.history.replaceState` URL scrubbing, zero `localStorage` token storage), `ForgotPassword`, `ResetPassword`, Settings security badges / Google linking / Google-only `Set a Local Password`, and `<meta name="referrer" content="no-referrer" />`.
