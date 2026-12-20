# PROJECT_STATUS.md — Development Progress & Verification Log

## Current Branch & Phase
- **Branch**: `feature/resume-builder`
- **Completed Phases**: Phase 1 (UI Redesign & Layout Foundation), Phase 1.1 (AI Stabilization & Progressive Loading), Phase 1.2.1 (Workspace Audit), Phase 1.2.2 (Canonical Skill Detection), Phase 1.2.3A (Resume AI Grounding), Phase 1.2.3B (Career Assistant Accuracy), Phase 1.2.3C (AI Provider Latency Optimization), Phase 1.2.4 (ATS Compatibility Scoring Engine), Phase 1.2.5 (Resume Quality Scoring Engine), Phase 1.2.6 (Intelligent Job Matching Engine), Phase 1.2.7 (Frontend Integration & Assessment Experience), Phase 1.2.8 (Calibration & Stabilization), Phase 1.2.8A (Score Transparency & Hyperlink Grounding), Phase 1.2.8B (Advanced PDF Parsing & Parse Readiness), Phase 1.2.8C (Focused Correctness, Security & Calibration), Phase 1.2.8D (Final Acceptance, Documentation & Git Checkpoint Preparation), Phase 2.1 (Resume Builder Backend Architecture, Schema & API Foundation), Phase 2.2 (Interactive Resume Editor), Phase 2.3 (Real-Time Resume Preview), Phase 2.4 (Fixed Template and Design Customization), Phase 2.5 (Text-Selectable PDF Export)
- **Next Scheduled Milestone**: Phase 2.6 — AI-Assisted Resume Content Improvement

## Completed Features
### Phase 1
- Shared `AppLayout` (`Sidebar` + `Header` + `<Outlet />`) with persistent collapsed state and mobile slide-over drawer.
- `ProtectedRoute` JWT guard and grouped navigation (`WORKSPACE`, `RESUME STUDIO`, `CAREER INTELLIGENCE`, `ACCOUNT`).
- Light / Dark / System theme architecture with `localStorage` persistence.
- Separated `ResumeAnalyzer` (`/resume-analyzer`, `/resume` redirect) and `JobMatcher` (`/job-matcher`).
- Centralized Axios client (`client/src/services/api.js`).
- Single-template schema foundation (`client/src/lib/resumeTemplateSchema.js`) and planned placeholders.

### Phase 1.1
- **Centralized AI Service (`aiService.js`, `geminiService.js`, `groqService.js`, `fallbackService.js`)**:
  - Removed hidden SDK retries (`attempts: 1`, `maxRetries: 0`), added per-provider timeouts + overall deadline + `AbortController` cancellation.
  - Fixed `geminiService.js` bug where Job Matcher's `responseSchema` was applied to all Gemini calls.
  - Configurable provider priority (`AI_PROVIDER_PRIORITY`), sanitized timing telemetry, fence-stripping, and schema validation.
- **Canonical Skill Detection (`server/src/utils/skillUtils.js`)**:
  - Word-boundary safe matching (`Java` vs `JavaScript`, `C` vs `C++`/`C#`), deduplicated `Node.js`/`NodeJS` aliases.
- **ATS Readiness Scoring & Transparency (`resumeController.js`)**:
  - Heading-based section detection, fresher-fair experience/project readiness rubric, scoped measurable outcome checks, PDF metadata formatting checks, and explicit `ATS Readiness Score` disclaimer & formatting limitations disclosure.
- **Progressive Result Loading & Frontend Resilience**:
  - Two-step deterministic-first flow (`?mode=deterministic` + `/feedback`) with skeleton loaders, preserved deterministic results on AI failure, and PDF-free retry.
  - `ErrorBoundary` resetting on route navigation + `safeRender.js` preventing `[object Object]` or React render crashes.
- **Ollama Removal**:
  - Migrated `resumeImproveController.js` and `aiController.js` from local Ollama (`11434`) to cloud AI via `aiService.js`, returning `503` cleanly when unavailable.
- **Mobile & Modal Fixes**:
  - Flex-column modals (`shrink-0` header/footer + `flex-1 overflow-y-auto` body + `100dvh`) in `ApplicationModal.jsx`, `Applications.jsx`, and `SaveApplicationModal.jsx`.
  - Mobile-safe notification drawer in `Dashboard.jsx` and compact `320px`-safe spacing in `Header.jsx` and `ThemeSwitcher.jsx`.

### Phases 1.2.2 – 1.2.3C
- **Canonical Skill Engine (`server/src/utils/skillUtils.js`)**: Expanded to `66` canonical entries with longest-phrase-first masking and conservative short-token matching.
- **AI Grounding (`server/src/utils/aiGroundingUtils.js`)**: Untrusted-data wrapping (`<UNTRUSTED_...>`), dynamic temporal context, numeric placeholder sanitization, fabricated technology filtering/rejection.
- **Career Assistant Accuracy (`aiController.js`)**: Grounded application context, deterministic `buildCalendarSkeleton` + `normalizeRoadmapDays` (exact day count, weekday alignment, daily minute totals), timezone support with UTC fallback.
- **AI Provider Latency Optimization (`aiService.js`, `geminiService.js`, `groqService.js`)**: Default `groq,gemini` (`openai/gpt-oss-120b` + `gemini-3.1-flash-lite` fallback), `8000ms` per-provider timeout, `15000ms` total deadline, late-response `settled` guard, immediate failover on quota/auth/model errors, and 3-failure `30s` cooldown.
- **Automated Backend Suite**: `cd server && node --test tests/*.test.js` — **39/39 passed**.

### Phase 1.2.4
- **Dedicated ATS Compatibility Scoring Engine (`server/src/services/ats/*`, `ats-compatibility-v1.0.0`)**:
  - Modular parseability & structure engine independent of candidate qualifications and AI availability (`pdfExtractionService.js`, `sectionParserService.js`, `contactExtractorService.js`, `dateRecognitionService.js`, `layoutAssessmentService.js`, `atsCompatibilityEngine.js`, `atsCompatibilityConfig.js`).
  - Uses `75%` unrounded minimum assessment coverage + mandatory `criticalExtractionPassed` gate; marks non-exposed parser geometry checks (`lay_overlapping_text`, `lay_visual_alignment`) `Unverified` with `0` credit.
  - Exposes additive `atsCompatibility` field on `POST /api/resume/analyze` while preserving legacy `atsScore`, `atsBreakdown`, and `skills`.
  - **Automated Backend Suite**: `cd server && node --test tests/*.test.js` — **47/47 passed** (`0` failed).

### Phase 1.2.5
- **Dedicated Resume Quality Scoring Engine (`server/src/services/resumeQuality/*`, `resume-quality-v1.0.0`)**:
  - Role-independent, deterministic content engine evaluating Experience & Projects (`25`), Practical Skill Evidence (`20`), Achievements & Impact (`20`), Clarity & Writing (`15`), Completeness & Organization (`10`), and Education & Qualifications (`10`), independent of ATS Compatibility and AI availability.
  - Supports career-stage adaptation (`early_career`, `experienced`, `uncertain`) including internships, freelance/contract work, qualitative fresher outcomes without numerical metrics, vocational/alternative pathways, and optional certifications (`Not applicable` when absent).
  - Enforces unrounded `75%` minimum coverage + meaningful-content density gate, marks nuanced grammar/unfamiliar technology stacks `Unverified` (`0` credit), redacts raw PII, and exposes `analysis.resumeQuality` additively on `POST /api/resume/analyze`.
  - **Automated Backend Suite**: `cd server && node --test tests/*.test.js` — **58/58 passed** (`0` failed).

### Phase 1.2.6
- **Intelligent Job Matching Engine (`server/src/services/jobMatch/*`, `job-match-v1.0.0`)**:
  - Modular JD requirement & relevance engine independent of ATS Compatibility and Resume Quality (`Required Skills 40`, `Relevant Experience & Projects 25`, `Preferred Skills 15`, `Education & Qualifications 10`, `Role & Responsibilities 5`, `Soft Skills 5`).
  - Supports `ALL` / `ANY_OF` / `MIN_COUNT` alternative groups, excludes company/benefits noise and learning-intention phrases, merges concurrent employment intervals without double-counting, separates unrelated roles from job-relevant roles, supports degree specializations and independent mandatory eligibility (`Meets stated requirements`, `Does not meet stated requirements`, `Insufficient evidence`, `Not specified`).
  - Exposes `result.jobMatchAssessment` additively on `POST /api/job-match/match` while preserving legacy `matchScore`, `matchedSkills`, `missingSkills`, and Add to Applications compatibility.
  - **Automated Backend Suite**: `cd server && node --test tests/*.test.js` — **65/65 passed** (`0` failed).

### Phase 1.2.7
- **Frontend Assessment Integration (`client/src/lib/*`, `client/src/components/assessment/*`, `ResumeAnalyzer.jsx`, `JobMatcher.jsx`, `AICareer.jsx`, `SaveApplicationModal.jsx`)**:
  - Replaced legacy combined Resume Analyzer view with independent **ATS Compatibility** and **Resume Quality** cards (career stage + coverage + expandable criteria/limitations + copyable AI improvements & Retry).
  - Upgraded **Job Matcher** to consume `jobMatchAssessment` (`experienceSummary`, `eligibility` warning card, `RequirementGroupCard` for `ALL`/`ANY_OF`/`MIN_COUNT`, 6-category breakdown, monotonic request guards, and Add to Applications compatibility).
  - Integrated browser IANA timezone (`getBrowserTimezone()`) in `AICareer.jsx`.
  - Resolved Section 16 backend edge checks (`eligibilityAssessment.js`, `experienceMatcher.js`, `jobRequirementParser.js`, `jobMatchController.js` prompt sanitization).
  - **Verification**: Backend **65/65 passed**, Client adapter tests **4/4 passed**, `npm run lint` passed, `npm run build` passed (`297ms`), live API + Groq verified on `PORT=5001`. Chrome browser verification blocked by missing `DevToolsActivePort` (scheduled for Phase 1.2.8).

## Known Notes / Environment
- On macOS, AirPlay Receiver listens on port `5000`; run the workspace backend with `PORT=5001` from `server/` (`cd server && PORT=5001 npm run dev`).
- Stop any older background server process from outside this repo before running on port `5001`.

## Roadmap
- **Phase 2**: Interactive ATS Resume Builder (single fixed template + text-selectable PDF export).
- **Phase 3**: Skill Gap Analysis & personalized learning roadmaps.
- **Phase 4**: Career Journey timeline & analytics.
- **Phase 5**: Production readiness, security review, and deployment.


## Phase 1.2.8 — Final Verification, Calibration & Stabilization (Completed)
- **Completed**:
  - Calibrated ATS Compatibility (`v1.1.0`), Resume Quality (`v1.1.0`), and Intelligent Job Match (`v1.1.0`) engines fixing `BUG-22` through `BUG-33`.
  - Added deterministic post-generation AI grounding contradiction checks, selected-text-only Resume Content Improvement default (`includeFullContext` toggle), and stricter Career Assistant event-date / roadmap rules.
  - Added pure-React `SafeMarkdown.jsx`, human-readable `CRITERION_LABELS`, priority improvements, `"Assessment Complete"` top-level badge, compact `RequirementGroupCard`, and independent Dashboard assessment display.
- **Verification**:
  - Backend tests: `cd server && node --test tests/*.test.js` -> `72/72` passing (including `phase1_2_8_regression.test.js`).
  - Frontend tests, lint & build: `5/5` adapter tests, ESLint (`0` errors), Vite production build (`268ms` / verified after final edits).
  - Live local API verification (`PORT=5001` against MongoDB + Groq): deterministic Resume Analyzer, AI Feedback, deterministic Job Matcher, Job Match AI Feedback, Resume Improve, and Career Assistant (`/api/ai/career`) verified HTTP `200` on synthetic fixtures.
  - Browser automation note: Live headless Chrome DevTools inspection via MCP remains blocked on host (`ENOENT` on `/Users/abhinavkumawat/Library/Application Support/Google/Chrome/DevToolsActivePort`); manual visual QA across viewports is recommended on next browser session.


## Phase 1.2.8A — Score Transparency & Hyperlink Grounding (Completed)
- **Completed**:
  - Added invariant-checked `scoreRange` calculations (`E`, `A`, `W`, `U`) across ATS Compatibility (`Parse Readiness (Beta)`), Resume Quality, and Job Match Relevance.
  - Upgraded `pdf-parse` hyperlink recovery & classification (`LinkedIn profile`, `GitHub profile`, `GitHub repository`, `other repository hosts`, `certification`, `personal portfolio`, `mailto:` email, `other`) with unsafe-scheme rejection and plain-text vs annotation-only origin tracking.
  - Wired HMAC-authenticated `structuredFactsToken` and tri-state (`present` / `not_detected` / `unknown`) AI prompt + post-generation grounding across initial analysis, progressive loading, and retries.
  - Updated `AssessmentScoreCard.jsx`, `assessmentAdapters.js`, `ResumeAnalyzer.jsx`, `JobMatcher.jsx`, `Dashboard.jsx`, and `AIInsights.jsx`.
- **Verification**:
  - Backend tests: `77/77` passing (`phase1_2_8a_transparency_links.test.js` + all prior suites).
  - Frontend tests, lint & build: `6/6` adapter tests, ESLint (`0` errors), Vite production build (`276ms`).
  - Live HTTP verification (`PORT=5001`, MongoDB + Groq) verified HTTP `200` with embedded annotation-only links (`90–98` Parse Readiness range, `76–81` Resume Quality range, `93` exact Job Match, zero false missing-link claims on retry).
- **Next Milestone**: `Phase 1.2.8B — Advanced PDF Parsing and Parse Readiness Assessment`.


## Phase 1.2.8B — Advanced PDF Parsing & Parse Readiness (Completed)
- **Completed**:
  - Reused the existing `PDFParse` document instance via `parser.load()` inside `pdfExtractionService.js` (no duplicate PDF binary parsing and no added npm dependency) to extract bounded coordinate geometry (`viewport.transform * item.transform`, ascent/descent, page rotation, `MAX_LAYOUT_SCAN_PAGES = 10`, `MAX_TEXT_ITEMS_PER_PAGE = 6000`, `MAX_TOTAL_TEXT_ITEMS = 30000`) and operator-list page content classification (`text`, `short_text`, `blank`, `image_only`, `vector_outlined`, `unknown`), kept strictly in request-scoped memory and destroyed in `finally`.
  - Added coordinate-aware layout assessment (`layoutAssessmentService.js`) with superscript/subscript line grouping, repeated running header/footer exclusion, coordinate-backed word fragmentation checks, stream-adjacency column/table/reading-order validation (clean multi-column, full-width headings, and row-major tables preserved), bounded sweep-line `lay_overlapping_text` checks (`80,000` comparison budget), and boundary-overflow / chaotic-inversion `lay_visual_alignment` ("Text Positioning & Boundary Integrity") checks.
  - Added coordinate-backed structured field & date association (`fieldAssociationService.js`) supporting right-aligned dates, adjacent-line dates, multiline degree/project headers, expected graduation, and cross-entry boundary ambiguity detection.
  - Upgraded ATS Compatibility Engine to `ats-compatibility-v1.4.0`: removed `<40` words per-page arbitrary penalty, separated `fs_page_processing` from text presence, enforced full-document `100%` page scan gate for geometry checks (returning `Unverified` on `>10` page partial scans or complex/over-cap geometry), fixed `sec_core_headings` recognized count, and updated client label `CRITERION_LABELS.lay_visual_alignment` to `"Text Positioning & Boundary Integrity"`.
- **Verification**:
  - Backend tests: `cd server && npm test` -> **89/89 passing** (`0` failed, including `phase1_2_8b_pdf_layout.test.js` with pure-Node binary PDF generators).
  - Frontend tests, lint & build: `cd client && npm test && npm run lint && npm run build` -> **6/6 adapter tests passing**, ESLint (`0` errors), Vite production build clean (`250ms`).
  - Real workspace PDF check (`private/Abhinav_Kumawat_Resume_Links.pdf`): `Parse Readiness (Beta)` = `100` (exact, `100%` coverage, `64` text items verified, `0` colliding pairs, `extractWallMs=48ms`, `evalMs=11ms`).

## Phase 1.2.8C — Focused Correctness, Security & Calibration (Completed)
- **BUG-37 (`applicationController.js`, `client/src/lib/applicationPayload.js`, `Applications.jsx`, `ApplicationModal.jsx`, `SaveApplicationModal.jsx`)**: Replaced unrestricted `...req.body` / `findOneAndUpdate(..., req.body)` with strict schema-aligned field allowlisting, `$`-operator/dotted-path/protected-field rejection, strict 24-hex ObjectId checks, impossible-calendar-date rejection, `null`/`""` clearing limited to nullable dates (`interviewDate`, `deadline`), explicit `{ $set }` + `runValidators`, and reusable client payload sanitization.
- **BUG-35 (`qualificationMatcher.js`, `eligibilityAssessment.js`, `jobRequirementParser.js`)**: Separated numerical qualification relevance from mandatory eligibility, evaluating each candidate degree block independently (preventing cross-credential conflation), enforcing discipline mismatches (`BA in History` vs mandatory `Computer Science` -> `Does not meet stated requirements`), separating generic STEM/Mechanical branches from CS unless `"related field"` is explicitly stated, keeping missing fields as `Insufficient evidence`, and excluding preferred degrees from mandatory failures.
- **BUG-36 (`corsConfig.js`, `app.js`, `server.js`)**: Replaced hardcoded `http://localhost:5173` CORS with environment-configurable `CORS_ALLOWED_ORIGINS` (strict HTTP/HTTPS origin parser rejecting wildcards `*`, embedded credentials, paths, queries, fragments, and malformed entries without silent normalization), preserving narrow dev defaults (`localhost` / `127.0.0.1` ports `5173`, `5174`), `x-timezone` custom header preflight, and fail-closed production enforcement.
- **BUG-38 (`scoreTransparencyUtils.js`, `assessmentAdapters.js`, `AssessmentScoreCard.jsx`)**: Enforced strict `typeof === "number" && Number.isFinite` input validation on `earnedPoints`, `assessableWeight`, `applicableWeight`, and `minCoverageThreshold` so `null`, `undefined`, booleans, arrays, objects, and empty/non-numeric strings never coerce into `0`, while preserving valid `0` scores and `FLOAT_EPSILON = 1e-6` rounding tolerance across backend and frontend adapters.
- **BUG-39 (`skillEvidenceAssessment.js`, `technicalSkillMatcher.js`)**: Split clauses across sentence boundaries while preserving `.js` skill names, decimals, version numbers, and abbreviations; blocked unlinked keyword dumps from receiving `mention_only` or alignment credit while keeping substantive `Tech stack:` credit (`0.7x`) and detailed sentence depth intact. Keyword-soup stress score dropped from `39` (`11/20` practical skills) to `32` (`5/20`).
- **Calibrations & Versions**: Upgraded engines to `ats-compatibility-v1.4.1` (eliminating duplicate `FAILED` deductions on unreadable non-password PDF containers), `resume-quality-v1.4.0`, and `job-match-v1.4.0` (conservative full-stack/auth/database/maintenance responsibility matching + additive `requiredSkillsSummary` displayed in `JobMatcher.jsx`).
- **Verification**:
  - Backend tests: `cd server && npm test` -> **95/95 passing** (`0` failed).
  - Frontend tests, lint & build: `cd client && npm test && npm run lint && npm run build` -> **8/8 adapter tests passing**, ESLint clean (`0` errors), Vite production build clean.
  - Live HTTP + MongoDB + Groq verification passed (`OPTIONS` preflight, Application CRUD/authz/validation, Resume Analyzer, Job Matcher, Career Assistant `x-timezone`). Headless Chrome UI verification blocked (`DevToolsActivePort` unavailable on host).

## Phase 1.2.8D — Final Acceptance, Documentation & Git Checkpoint Preparation (Completed)
- **BUG-40 (`client/src/services/api.js`, `ResumeContext.jsx`, `AppLayout.jsx`, `Sidebar.jsx`, `Dashboard.jsx`, `ResumeAnalyzer.jsx`, `JobMatcher.jsx`, `AICareer.jsx`)**: Implemented cross-user session isolation across explicit logout, `401` session expiration, and in-tab account switches via session epoch tracking, `AbortController` registration to cancel pending async requests and ignore stale responses, `<Outlet key={sessionEpoch} />` + keyed `ErrorBoundary` page remounts, and user-namespaced `dismissedCareerNotifications_<userId>` keys while preserving UI theme/sidebar preferences.
- **BUG-41 (`server/src/controllers/authController.js`)**: Hardened authentication input validation with strict primitive string checks (`400` on missing/nested-object/array inputs), email `.trim().toLowerCase()`, un-trimmed password validation, unified `6`-char minimum and `72`-byte bcrypt ceiling enforcement across `register` and `changePassword`, unified `401` login failure message, `409` duplicate email handling, and sanitized `safeAuthLog` (`error?.name` + `error?.code` only).
- **Security & Dependency Audit (`npm audit fix`, no `--force`)**: Eliminated all runtime vulnerabilities in both packages (`server --omit=dev`: `0` vulnerabilities down from `8`; `client` full & runtime: `0` vulnerabilities down from `11`), leaving only `2 moderate` dev-only advisories (`minimatch` inside `nodemon`) that would require a breaking `--force` downgrade.
- **Environment Templates, CI & Documentation**: Updated `.gitignore` (`!.env.example`), added placeholder-only `server/.env.example` and `client/.env.example`, added `.github/workflows/ci.yml` (`Node 22`, `contents: read`), and rewrote root `README.md`. Preserved frozen deterministic scoring engines (`ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`, `job-match-v1.4.0`).
- **Verification**:
  - Backend automated tests (`cd server && npm test`): **97/97 passing** (`0` failed, including `phase1_2_8d_acceptance.test.js`).
  - Client tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **9/9 passing**, ESLint (`0` errors), Vite `v8.4.4` production build clean.
  - Live API + MongoDB + Groq acceptance passed across Auth, Applications (`BUG-37` / cross-user protection), Resume Analyzer (valid/corrupt/empty-scan PDFs + AI feedback), Resume Improve, Job Matcher (deterministic + AI feedback), and Career Assistant (`x-timezone: Asia/Kolkata`).
  - Isolated local headless Chrome CDP UI verification passed across `1440px`, `1024px`, `768px`, and `390px` viewports (Register -> Dashboard, theme toggle, Applications add modal, Resume Analyzer PDF upload, Job Matcher, and `BUG-40` logout -> User B same-tab isolation, `0` console errors).
- **Next Scheduled Milestone**: `Phase 2 — ATS Resume Builder`.

## Phase 2.1 — Resume Builder Architecture, Database Schema & API Design (Completed)
- **Model & Template Config (`server/src/models/Resume.js`, `server/src/config/resumeTemplateConfig.js`)**: Implemented strict Mongoose `Resume` schema (`strict: "throw"`, `{ _id: false }` subdocuments, unshared default factories, `{ user: 1, updatedAt: -1, _id: -1 }` compound index, immutable `user` & `schemaVersion: "resume-builder-v1"`). Enforced `AGENTS.md` Constraint #5 (`templateId: "ats-single-column-v1"`, `pageSize: "A4"` / `"LETTER"`, `fontFamily: "helvetica"`, `accentColor: "#000000"`, bounded typography/spacing settings).
- **Validator, Service & Routes (`server/src/utils/resumeBuilderValidator.js`, `resumeBuilderService.js`, `resumeBuilderController.js`, `resumeBuilderRoutes.js`, `server/src/app.js`)**: Mounted protected `/api/resumes` (`POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`) with route-scoped `express.json({ limit: "256kb" })` before global JSON middleware and explicit `413 PAYLOAD_TOO_LARGE` error handling.
- **Security, Partial PATCH & Optimistic Concurrency**: Enforced `isStrictObjectId`, prototype-pollution & `$`/`.` rejection, stable entry/section IDs (auto-generated on omit, unique per scope, collision-checked against built-ins), partial dates + flag consistency, URL scheme/credential checks, plain-text programming syntax preservation, metadata-only `GET /api/resumes`, section metadata reconciliation, no-op vs empty PATCH handling, and atomic `{ _id, user, revision: baseRevision }` CAS updates (`409 REVISION_CONFLICT` on stale edits, `404` on cross-user access).
- **Verification**:
  - Backend automated tests (`cd server && npm test`): **102/102 passing** (`0` failed, including `phase2_1_resume_builder.test.js`).
  - Client tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **9/9 passing**, ESLint (`0` errors), Vite `v8.4.4` build clean.
  - Live MongoDB verification passed across real `Resume` CRUD, pagination metadata projection, cross-user `404`, concurrent `Promise.all` `PATCH` (`200` + `409 REVISION_CONFLICT`), and `413` oversized payload rejection.
- **Next Scheduled Milestone**: `Phase 2.2 — Interactive Resume Editor`.

## Phase 2.2 — Interactive Resume Editor (Completed)
- **Data Router & Workspace (`client/src/App.jsx`, `client/src/routes/navigation.js`, `client/src/pages/ResumeBuilder.jsx`)**: Upgraded to React Router v7 `createBrowserRouter` + `<RouterProvider />` enabling `useBlocker` unsaved-navigation protection while preserving all Phase 1 routes, guards, and back/forward history; updated `/resume-builder` badge to `"Beta"`.
- **Schema, Validation, Diffing & State (`client/src/lib/resumeTemplateSchema.js`, `resumeBuilderValidation.js`, `resumeEditorState.js`, `client/src/services/resumeBuilderApi.js`)**: Aligned draft schema to `resume-builder-v1`, enforced UTF-8 `256 KB` payload limits, partial dates/flag rules, minimal diff `PATCH` construction, 3-way mid-save edit reconciliation by stable entry ID, synchronous in-flight save locks, and `409 REVISION_CONFLICT` / uncertain save recovery.
- **Modular Editor Components (`client/src/components/resumeBuilder/*`)**: Implemented `ResumeDraftList` (pagination Load More, Create, Open, Delete confirm), `ResumeEditorToolbar`, `ResumeSectionNav` (fixed Personal Info + Move Up/Down + Hide/Restore + Custom Sections), `PersonalInfoEditor`, `SummaryEditor`, `TechnicalSkillsEditor`, `RepeatableEntrySection` (`education`, `experience`, `projects`, `certifications` + `BulletsEditor`), `SimpleEntryListEditor` (`achievements`, `languages`), `CustomSectionsEditor`, `SectionSettingsModal`, and `EditorDialogs` (`UnsavedChangesDialog`, `RevisionConflictModal`, `ConfirmDeleteModal`).
- **Verification**:
  - Backend automated tests (`cd server && npm test`): **102/102 passing** (`0` failed).
  - Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **13/13 passing** (`resumeBuilder.test.mjs` + Phase 1 tests), ESLint (`0` errors), Vite `v8.4.4` build clean.
  - Isolated headless Chrome CDP verification passed across Phase 1 Data Router navigation/back/forward, all 10 Resume Builder sections, Section Settings modal, `Save` (`Rev 2`), `useBlocker` Save & Continue (`Rev 3`), browser reload persistence, simulated `409 REVISION_CONFLICT` local draft preservation & confirmed reload (`Rev 4`), `1440px`/`1024px`/`768px`/`390px` Light & Dark layouts, and Logout -> User B isolation (`0` console errors).
- **Next Scheduled Milestone**: `Phase 2.3 — Real-Time Resume Preview`.

## Phase 2.3 — Real-Time Resume Preview (Completed)
- **Pure View Model (`client/src/lib/resumePreviewModel.js`)**: Implemented framework-free transformation mapping live `state.draft` to ordered monochrome single-column sections (`ats-single-column-v1`) honoring `sectionMeta`, partial dates, link sanitization, incomplete draft resilience, `A4`/`LETTER` `pt`/`px` specs, and usable-height page count estimation.
- **Preview Components & Responsive Workspace (`client/src/components/resumePreview/*`, `ResumeEditorToolbar.jsx`, `ResumeSectionNav.jsx`, `ResumeBuilder.jsx`)**: Built `ResumePreviewPanel`, `ResumePreviewToolbar`, `ResumeDocument`, `ResumeHeader`, `ResumeSection`, `ResumeEntry`, and `ResumeBulletList` rendering black text on `#ffffff` white paper in Light & Dark themes, `Fit`/`75%`/`100%`/`125%` zoom, and `ResizeObserver`-driven `Editor | Split | Preview` switching without extra API/DB calls.
- **Verification**:
  - Backend automated tests (`cd server && npm test`): **102/102 passing** (`0` failed).
  - Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **17/17 passing** (`resumePreview.test.mjs` + all prior suites), ESLint (`0` errors), Vite `v8.4.4` build clean.
  - Isolated Chrome CDP verification passed across `1440px`, `1280px`, `1024px`, `768px`, and `390px` (Light & Dark themes, zero backend requests during preview edits/zoom, sidebar collapse/expand, multi-page estimation, `0` console errors) with 7 synthetic screenshots captured.
- **Next Scheduled Milestone**: `Phase 2.4 — Fixed Template and Design Customization`.

## Phase 2.4 — Fixed Template and Design Customization (Completed)
- **Design Schema, Presets & Validation (`client/src/lib/resumeTemplateSchema.js`, `resumeBuilderValidation.js`)**: Exported formatting presets (`Compact`: `9.5 / 1.1 / 6 / compact`; `Balanced`: `10.5 / 1.25 / 12 / normal`; `Spacious`: `11.5 / 1.4 / 18 / spacious`) with derived `Custom` detection, `applyFormattingPreset` preserving `pageSize` and resume content, strict `validateTemplateSettings` rejecting invalid enums/numeric strings/`NaN`/`Infinity`/out-of-range numbers while preserving valid off-step saved settings, and `"design"` validation error navigation.
- **Minimal Diff PATCH & Per-Key Mid-Save Reconciliation (`client/src/lib/resumeEditorState.js`)**: Scoped `buildResumePatchPayload` to emit only modified keys under `patch.templateSettings`, and upgraded `reconcileSaveSuccess` to reconcile `templateSettings` key-by-key against `submittedSnapshot`.
- **Accessible Design Drawer & UI Polish (`client/src/components/resumeBuilder/DesignSettingsDrawer.jsx`, `ResumeEditorToolbar.jsx`, `ResumeSectionNav.jsx`, `ResumeHeader.jsx`, `ResumePreviewToolbar.jsx`, `ResumePreviewPanel.jsx`, `resumePreviewModel.js`, `ResumeBuilder.jsx`)**:
  - Added non-modal desktop (`>= lg`) / modal mobile (`< lg`) `DesignSettingsDrawer` with focus movement, `Esc` focus restoration, paired range/numeric controls, `Compact`/`Balanced`/`Spacious` presets, `A4`/`US Letter`, margins, confirmed `Reset Formatting to Defaults` (restoring `A4`), and invalidated formatting-only `Undo`.
  - Fixed `computeFitScale` without an artificial `0.32` floor, added window `resize` sync alongside `ResizeObserver`, replaced clipped mobile section pills with `<select id="mobile-section-select">`, reorganized compact two-row toolbar with muted `v{revision}`, and removed wrapped `|` contact separators and internal caption text.
- **Verification**:
  - Backend automated tests (`cd server && npm test`): **102/102 passing** (`0` failed).
  - Client tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **22/22 passing** (`resumeDesignSettings.test.mjs` + all prior suites), ESLint (`0` errors), Vite `v8.4.4` build clean.
  - Isolated Chrome CDP passed across `1440px`, `1280px`, `1024px`, `768px`, and `390px` (Light & Dark themes, `0` backend requests during customization, keyboard `Esc` focus restoration, Save + reload persistence, mobile `A4`/`LETTER` Fit zero overflow, `0` console errors) with 7 synthetic screenshots verified.
- **Next Scheduled Milestone**: `Phase 2.5 — Text-Selectable PDF Export`.

## Phase 2.5 — Text-Selectable PDF Export (Completed)
- **PDF Engine & Bundled Fonts (`client/package.json`, `client/src/assets/fonts/*`, `client/src/lib/resumePdfFonts.js`)**: Installed `pdfkit@^0.21.0` (MIT) and bundled SIL OFL-1.1 **Liberation Sans** (`Regular`, `Bold`, `Italic`, `BoldItalic`) locally with zero CDN fetches. Implemented lazy binary loading and separated rendering/shaping checks (`getRenderingLimitationForCodePoint`, blocking RTL/Indic/CJK/Emoji even when glyph tables exist such as Hebrew) from per-style font-face glyph availability (`regular`, `bold`, `italic`, `boldItalic`), blocking visible unsupported characters without affecting hidden sections.
- **Grapheme-Safe Planner & Lazy Renderer (`client/src/lib/resumePdfLayout.js`, `client/src/lib/resumePdfExport.js`)**: Consumes pure `buildResumePreviewModel` output directly (`A4`/`LETTER` `pt`, exact `27/36/48 pt` margins, `9.5–12 pt` fontSize with zero auto-shrink, `1.0–1.6` lineSpacing, `6–24 pt` sectionSpacing), wraps via `Intl.Segmenter` graphemes, runs one authoritative multi-page cursor (`font: null`, `autoFirstPage: false`, `lineBreak: false`) with shared heading + first-entry keep-with-next rules, hanging bullets, right-aligned dates, and clickable `/Annots` URI boxes (`doc.link`).
- **Snapshot Workflow & CI Separation (`client/src/lib/resumePdfDownload.js`, `ResumeEditorToolbar.jsx`, `ResumeBuilder.jsx`, `.github/workflows/ci.yml`, `tests/integration/phase2_5_pdf_roundtrip.test.js`)**: Added **Download PDF** button exporting immutable snapshots without modifying MongoDB, sanitized `.pdf` filenames, duplicate-click lock, `sessionEpoch`/resume-switch/unmount cancellation, deterministic `URL.revokeObjectURL` cleanup, and dedicated `pdf_integration` CI job so `backend` and `frontend` jobs remain strictly isolated.
- **Verification**:
  - Clean-install `server` CI simulation (`npm ci && npm test`): **102/102 passing** (`0` failed); `npm audit --omit=dev`: **0 vulnerabilities** (`2` moderate dev-only `minimatch` via `nodemon`).
  - Clean-install `client` CI simulation (`npm ci && npm test && npm run lint && npm run build`): **28/28 passing**, ESLint (`0` errors), Vite `v8.4.4` build passing; `npm audit` & `npm audit --omit=dev`: **0 vulnerabilities**.
  - Cross-stack PDF integration test (`node --test tests/integration/phase2_5_pdf_roundtrip.test.js`): **1/1 passing** (Phase 1 `extractPdfData` + diagnostic `evaluateATSCompatibility`).
  - Isolated Chrome CDP passed across desktop (`1440px`) and mobile-emulated (`390px`) viewports (`0` backend/MongoDB mutations, `0` console errors); preview vs exported page counts matched (`1/1`, `2/2`, `3/3`, `1/1`, `1/1`), content completeness (`0` missing), section order, duplication, and hidden-section exclusion confirmed across all 5 synthetic PDF artifacts.
- **Next Scheduled Milestone**: `Phase 2.6 — AI-Assisted Resume Content Improvement`.

## Phase 2.6 — AI-Assisted Resume Content Improvement (Completed)
- **Backend Endpoint, Actions & Strict Grounding (`server/src/controllers/resumeImproveController.js`, `server/src/utils/aiGroundingUtils.js`)**: Reused `POST /api/resume-improve/improve` and `aiService.js` (`groq,gemini`, HTTP `503` on all-provider failure), preserving `ResumeAnalyzer.jsx` compatibility. Enforced `ALLOWED_IMPROVE_ACTIONS` (`improve_wording`, `make_concise`, `correct_grammar`, `professional_tone`), server-authoritative `BUILDER_FIELD_LIMITS`, `includeContext` opt-in validation, sanitized error logging, unit-mismatch detection (`15ms` vs `15%`), non-numeric claim checks, placeholder blocking, and HTML/XSS filtering while keeping `Array<T>`, `C++`, `C#`, `<=`, and `>=` intact.
- **Frontend Targeting, Privacy Modal & Stable Bullet Identity (`client/src/lib/resumeAiImprove.js`, `resumeEditorState.js`, `AiImproveModal.jsx`, `SummaryEditor.jsx`, `RepeatableEntrySection.jsx`, `SimpleEntryListEditor.jsx`, `CustomSectionsEditor.jsx`, `ResumeBuilder.jsx`)**: Enabled AI assistance strictly on Summary, Experience bullets, Project bullets, Achievements, and Custom item descriptions/bullets (excluding identity, education, certifications, skills, languages, dates, URLs, and grades). Default selected-text-only (`includeContext: false`) with explicit entry-metadata disclosure, client-only `bulletKeys` surviving duplicate bullets and reordering/deletion, stale-edit blocking, manual Apply updating live preview without auto-saving MongoDB, HTTP `503` Retry UI, and targeted single-field `Undo`.
- **Verification**:
  - Backend tests (`cd server && npm test`): **105/105 passing** (`0` failed, including `tests/phase2_6_resume_improve.test.js`).
  - Client tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **32/32 passing** (including `tests/resumeAiImprove.test.mjs`), ESLint (`0` errors), Vite `v8.4.4` production build passing.
  - Cross-stack PDF integration (`node --test tests/integration/phase2_5_pdf_roundtrip.test.js`): **1/1 passing**.
  - Limited synthetic live AI check (`improveResumeContent` on `experience_bullet`): `improve_wording` (`1739ms` Groq) and `make_concise` (`1031ms` Groq) succeeded with grounded rewrites (`canApplySafely: true`, `0` grounding warnings).
  - Isolated Chrome CDP passed on `1440px` & `390px` (Light & Dark themes): unsupported sections (`0` triggers), privacy opt-in (`includeContext: false` default + explicit metadata disclosure), duplicate-bullet isolation, preview sync (`0` premature saves), targeted Undo, MongoDB Save persistence, `503` + Retry recovery, and zero console/overflow errors.
- **Next Scheduled Milestone**: `Phase 2.7 — Integration with Existing Scoring Engines`.

## Phase 2.7 — Integration with Existing Scoring Engines (Completed)
- **PDF-Based Deterministic Scoring (`client/src/lib/resumeBuilderAssessment.js`)**: Generated in-memory PDFs directly from unsaved/saved `buildResumePreviewModel` snapshots via `generateResumePdfBytes` (lazy-loaded, `5 MB` cap checked, zero downloads/DB writes), reusing `POST /api/resume/analyze?mode=deterministic`, `POST /api/resume/feedback`, `POST /api/job-match/match?mode=deterministic`, and `POST /api/job-match/feedback` with frozen `ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`, and `job-match-v1.4.0`.
- **Freshness, Byte Caching & Consent UI (`client/src/components/resumeBuilder/ResumeAnalysisDrawer.jsx`, `ResumeEditorToolbar.jsx`, `ResumeBuilder.jsx`)**: Canonical SHA-256 fingerprints isolate rendered PDF changes from persistence metadata, UI state, and hidden-section edits; JD changes invalidate Job Match only; date changes flag staleness; bounded 1-entry PDF cache reuses unchanged bytes across Resume Assessment and Job Match; explicit privacy/AI disclosures separate deterministic upload from optional external AI feedback; conservative criterion links navigate to visible editable sections without overwriting `ResumeContext` or Dashboard summaries.
- **Verification**:
  - Backend tests (`cd server && npm test`): **107/107 passing** (`0` failed, including `tests/phase2_7_cleanup_privacy.test.js`).
  - Client tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **36/36 passing** (including `tests/resumeBuilderAssessment.test.mjs`), ESLint (`0` errors), Vite `v8.4.4` build passing with preserved lazy PDFKit/font chunking.
  - Cross-stack PDF integration & parity tests (`node --test tests/integration/phase2_*.test.js`): **2/2 passing** (verifying byte-level parity across engines, controllers, fresher hidden-section omission, multi-page `LETTER` PDFs, and incomplete drafts).
  - Isolated Chrome CDP passed across `1440px` & `390px` (Light & Dark themes): `0` uploads on drawer open, `0` browser downloads, `0` premature DB saves, `0` Dashboard `localStorage` leaks, real PDF extraction + scoring, cached byte reuse on Job Match, mocked AI feedback + `503` Retry recovery, recommendation navigation, **Outdated** detection + **Reanalyze**, and `0` console/overflow errors.
- **Phase 2.8 — Existing Resume Import**: **Complete** (`feature/resume-builder`, uncommitted).
  - Deterministic backend preview endpoint `POST /api/resumes/import/preview` (`resumeImportService.js`, `resumeImportController.js`, mounted before `express.json()` and `/:id` in `resumeBuilderRoutes.js`), full source block accounting, two-column & right-aligned date extraction, repo vs profile link separation, zero AI dependency (`import/assist` deferred), and atomic user-scoped `Idempotency-Key` support on `POST /api/resumes` (`corsConfig.js`, `Resume.js`, `resumeBuilderService.js`, `resumeBuilderController.js`).
  - Frontend `ResumeImportModal.jsx` + `resumeImportState.js` integrated into `ResumeDraftList.jsx` and `ResumeBuilder.jsx` with reused section editors, zero AI triggers during review, unmapped Assign/Copy/Discard actions, explicit acknowledgements, non-blocking export script warnings, uncertain-create recovery, and `sessionEpoch` isolation.
  - Verified (`111/111` backend tests, `38/38` frontend tests, `3/3` cross-stack PDF round-trip integration tests, ESLint `0` errors, Vite build clean, headless Chrome CDP across `1440px` & `390px` in Light & Dark modes).
- **Phase 2.9 — Saved Resume Management, Duplication and Autosave**: **Complete** (`feature/resume-builder`, uncommitted).
  - Backend: Server-wide title search (`search`), allowlisted sorting (`sort`), metadata-only list projection (`GET /api/resumes`), and protected atomic duplication (`POST /api/resumes/:id/duplicate`) with `expectedRevision` checks and `Idempotency-Key` replay/conflict enforcement.
  - Frontend: Search/sort/Rename/Duplicate/Quick PDF actions in `ResumeDraftList.jsx`, `DuplicateChoiceModal` + `RenameResumeModal` in `EditorDialogs.jsx`, 8-state status bar + **Autosave On/Off** + **Duplicate** in `ResumeEditorToolbar.jsx`, and `resumeAutosave.js` single-flight `1500ms` coordinator with `analyzeUncertainServerState`, validation/conflict/offline/deleted-resume pauses, navigation protection, and session timer cleanup.
  - Carry-forward check caught and fixed minor importer trailing punctuation (`AWS Certified Developer - 2025`) and dynamic 1/3–2/3 sidebar gutter detection in `reconstructCoordinatePageLines` (`resumeImportService.js`).
  - Verified against unit tests, live MongoDB unique index & concurrent idempotency, isolated Chrome CDP (`1440px`, `768px`, `390px`, Light/Dark, two-tab `409` conflict, offline & uncertain recovery, reload & logout isolation).
- **Phase 2.10 — Final Testing and Acceptance**: **Complete** (`feature/resume-builder`, uncommitted).
  - Extracted live MongoDB suite into `server/tests/mongodb/phase2_10_mongodb.test.js` (`npm run test:mongo`) + added `mongodb_integration` (`mongo:7` service) job to `.github/workflows/ci.yml`; fixed importer multi-entry block accounting & empty parenthesis cleanup in `resumeImportService.js`.
  - Clean-install verified under both **Node `v22.14.0` and `v26.15.0`**: `118/118` standalone backend tests (`0` skipped, including `phase2_10_security_audit.test.js`), `1/1` live MongoDB suite (`4/4` sub-checks), `44/44` frontend tests, ESLint `0` errors, Vite build clean, `6/6` cross-stack PDF export/8-layout import/parity integration tests, `0` prod npm vulnerabilities, full Phase 1+2 Chrome CDP walkthrough (`0` console/page/overflow errors), and updated `README.md` + interview demo checklist.

## Professional Authentication System Upgrade (`feature/auth-upgrade`)
- **Completed**:
  - Upgraded `User.js`, `authController.js`, `authRoutes.js`, `authMiddleware.js`, and `app.js` with Google Identity Services (`google-auth-library`), transactional SMTP email verification & password recovery (`nodemailer`), pre-account hijacking defense (credential-confirmed `/api/auth/verify-email` + account-claim reset flow), protected `/api/auth/link-google`, reauth-gated `/api/auth/set-password`, `tokenVersion` session invalidation, `express-rate-limit` protections, `Cache-Control: no-store`, and `migrateAuthUsers.js` non-verifying structural migration.
  - Upgraded `Login.jsx`, `Register.jsx`, `Settings.jsx`, `App.jsx`, `api.js`, and `index.html`, and added `AuthLayout.jsx`, `GoogleSignInButton.jsx`, `PasswordField.jsx`, `VerificationPendingCard.jsx`, `VerifyEmail.jsx`, `ForgotPassword.jsx`, `ResetPassword.jsx`, and `authValidation.js`.
  - Automated & environment readiness verified (`126/126` backend tests, `2/2` MongoDB integration suites, `6/6` cross-stack PDF/scoring integration tests, `48/48` frontend tests, ESLint `0` errors, Vite build clean, headless Chrome Light/Dark checks across `1280px` & `390px`, live `localhost:5001` + `localhost:5173` Google Client ID & Resend SMTP config loaded without `503 GOOGLE_AUTH_NOT_CONFIGURED`). *(Resend testing sender `onboarding@resend.dev` requires verified recipient address or custom domain verification for live multi-recipient email delivery.)*
- **Next Scheduled Milestone**: `Phase 3 — Intelligent Skill Gap Analysis` (postponed; Coming Soon preview only).

## Coming Soon Storytelling Previews (`feature/auth-upgrade`, uncommitted)
- **Intelligent Skill Gap Analysis (`/skill-gap`, `SkillGapPreview.jsx`)**: Postponed future feature; implemented strictly as a static, illustrative Coming Soon preview page (interactive role cards, conceptual skill-comparison visual, and 4-step roadmap preview — **no real analysis or user scores**).
- **Career Journey & Analytics (`/career-journey`, `CareerJourneyPreview.jsx`)**: Postponed future feature; implemented strictly as a static, illustrative Coming Soon preview page (fictional 6-month trend SVG chart, sample activity cards, and interactive milestone timeline — **no real analytics or user data queries**).
- **Shared Primitives**: Added `client/src/components/comingSoon/StoryShell.jsx` and reduced-motion-safe keyframes in `client/src/index.css`; kept sidebar `"Soon"` badges from `navigation.js`. Zero backend/database/AI changes.
