# PROJECT_STATUS.md — Development Progress & Verification Log

## Current Branch & Phase
- **Branch**: `feature/careerai-v2`
- **Completed Phases**: Phase 1 (UI Redesign & Layout Foundation), Phase 1.1 (AI Stabilization & Progressive Loading), Phase 1.2.1 (Workspace Audit), Phase 1.2.2 (Canonical Skill Detection), Phase 1.2.3A (Resume AI Grounding), Phase 1.2.3B (Career Assistant Accuracy), Phase 1.2.3C (AI Provider Latency Optimization), Phase 1.2.4 (ATS Compatibility Scoring Engine), Phase 1.2.5 (Resume Quality Scoring Engine), Phase 1.2.6 (Intelligent Job Matching Engine), Phase 1.2.7 (Frontend Integration & Assessment Experience)
- **Next Scheduled Milestone**: Phase 1.2.8 — Final Verification, Calibration and Stabilization (followed by Phase 2 ATS Resume Builder)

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
