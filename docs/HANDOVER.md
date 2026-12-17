# CareerAI V2 — Project Handover (`docs/HANDOVER.md`)

**Date:** 2026-12-15  
**Branch:** `feature/careerai-v2` (at commit `4e896e2`, with uncommitted Phase 1.1 changes preserved in working tree)  
**Scope:** Audit after Phase 1 & Phase 1.1; baseline for Phases 1.2.2–1.2.8.

---

## 1. Git & Workspace State

- **Active branch:** `feature/careerai-v2` (up to date with `origin/feature/careerai-v2`).
- **Latest commits:**
  - `4e896e2` — Complete CareerAI v2 Phase 1 UI redesign and project restructuring
  - `a242386` — Complete profile settings and dashboard features
  - `508c7d4` — Add project README
  - `dcdaa19` — Initial commit
- **Working tree:** Contains uncommitted Phase 1.1 implementation across **21 modified files** and **7 untracked files/directories** (`AGENTS.md`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `client/src/components/ErrorBoundary.jsx`, `client/src/lib/safeRender.js`, `server/src/utils/`, `server/tests/`). All preserved untouched.

---

## 2. Current Architecture Summary

### Frontend (`client/src/`)
- **Stack:** React 19, Vite 8, Tailwind CSS v4, React Router v7, Axios, Lucide React, Recharts.
- **Shell & Routing:** `App.jsx` wraps authenticated routes in `routes/ProtectedRoute.jsx` → `layouts/AppLayout.jsx` (`components/layout/Sidebar.jsx`, `components/layout/Header.jsx`, `components/ErrorBoundary.jsx` with `resetKey={location.pathname}`, `<Outlet />`).
- **State & Utilities:**
  - `context/ThemeContext.jsx` + `index.css` CSS variables (Light / Dark / System persisted in `localStorage`).
  - `context/ResumeContext.jsx` (shared session `activeResumeFile` + `lastAnalysis`).
  - `services/api.js` (Axios instance with `VITE_API_URL || "http://localhost:5001"`, JWT header injection, `401` redirect/cleanup).
  - `lib/safeRender.js` (`toDisplayText`, `toStringList`, `normalizeSkillEvidenceList`).
- **Pages:** `Landing`, `Login`, `Register`, `Dashboard`, `Applications`, `ResumeAnalyzer`, `JobMatcher`, `AICareer`, `Profile`, `Settings`, plus planned placeholders (`ResumeBuilder` + `lib/resumeTemplateSchema.js`, `ComingSoon` for `/skill-gap` and `/career-journey`).

### Backend (`server/src/`)
- **Stack:** Node.js, Express 5, Mongoose 9, JWT, `bcryptjs`, Multer, `pdf-parse` (`PDFParse` v2), `@google/genai`, `groq-sdk`.
- **Routes & Controllers:**
  - `/api/auth` (`authRoutes.js` / `authController.js`)
  - `/api/applications` (`applicationRoutes.js` / `applicationController.js`)
  - `/api/resume` (`resumeRoutes.js` / `resumeController.js`): `POST /analyze` (supports `?mode=deterministic`) + `POST /feedback`
  - `/api/job-match` (`jobMatchRoutes.js` / `jobMatchController.js`): `POST /match` (supports `?mode=deterministic`) + `POST /feedback`
  - `/api/resume-improve/improve` (`resumeImproveController.js`)
  - `/api/ai/career` (`aiController.js`)
- **AI Orchestration (`services/ai/`):**
  - `aiService.js`: `generateStructuredJSON`, `generateText`, configurable `AI_PROVIDER_PRIORITY` (`gemini,groq`), `AI_PROVIDER_TIMEOUT_MS` (`12000`), `AI_TOTAL_DEADLINE_MS` (`20000`), `AbortController` timeout cancellation, markdown-fence stripping, object-to-string coercion, `AIUnavailableError` (`503`).
  - `geminiService.js`: per-call `responseSchema`, `retryOptions: { attempts: 1 }`, `GEMINI_MODEL` (`gemini-3.8-flash` default).
  - `groqService.js`: `maxRetries: 0`, `GROQ_MODEL` (`openai/gpt-oss-120b` default).
  - `fallbackService.js`: deterministic fallback generators (`createFallbackAnalysis`, `createResumeFallbackFeedback`).
- **Tests:** `server/tests/phase1_1.test.js` (14 `node:test` specs).

---

## 3. Phase 1.1 & 1.2.2 Status

### Completed (Phase 1.1)
- Centralized AI orchestrator (`aiService.js`) with bounded timeouts, `AbortController` cancellation, no hidden SDK retries, configurable provider priority, and sanitized latency logging.
- Fixed `geminiService.js` global `responseSchema` bug that broke Resume Analyzer `strengths`/`weaknesses`/`suggestions`.
- Removed local Ollama (`11434`) dependency from `resumeImproveController.js` and `aiController.js`; both now use cloud AI with HTTP `503` on total outage (no fabricated AI output).
- Added progressive 2-step loading (`?mode=deterministic` + `/feedback`) with skeletons, preserved deterministic results on AI failure, PDF-free retry, `ErrorBoundary`, and `safeRender.js`.
- Fixed modal footer clipping (`flex-col` + `shrink-0` header/footer + `flex-1 overflow-y-auto` body + `100dvh`) in `ApplicationModal.jsx`, `Applications.jsx`, and `SaveApplicationModal.jsx`, plus mobile notification drawer positioning in `Dashboard.jsx`.
- Created `AGENTS.md`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, and `server/tests/phase1_1.test.js`.

### Completed (Phase 1.2.2 — Skill Detection & Normalization)
- **Root causes fixed (`server/src/utils/skillUtils.js`)**:
  - Replaced independent per-alias regex checks with boundary-aware, longest-phrase-first span masking (`scanSkillsWithMasking`) plus non-skill compound masking (`GitLab`, `Gitea`, `Objective-C`, `USB-C`, `Type-C`, `B2C`, `C-level`, `C-suite`, `R&D`, `H&R`).
  - Eliminated overlapping alias leaks: `JavaScript` / `Java Script` / `Java-Script` no longer trigger `Java` unless `Java` appears independently; `Node.js` / `NodeJS` / `Node JS` no longer trigger `JavaScript` from `JS`; `GitHub` / `GitLab` no longer trigger `Git` unless `Git` appears independently; `C` no longer matches `C++`, `C#`, `Objective-C`, `USB-C`, or `B2C`.
  - Updated `getSkillEvidence` to use masked `extractSkills(line)` so `"Node JS"` lines never appear as false evidence for `JavaScript`, while preserving original extracted text.
  - Added conservative case/context-aware boundaries for `Go`, `R`, `C`, and `Express` to prevent false positives in unrelated English prose (`"Go to market"`, `"express my interest"`, `"R&D"`).
- **Dictionary expansion**: Expanded `SKILLS` from **34** entries to **66** canonical entries across Programming, Frontend, Backend, Databases, Cloud/DevOps, Data Science/ML, Testing, Core Concepts/Tools, and Soft Skills, deduplicating aliases (`React.js`/`React`, `Express.js`/`Express`, `Node.js`/`NodeJS`/`Node JS`, `OOP`/`Object-Oriented Programming`, `DSA`/`Data Structures and Algorithms`, `JWT`/`JSON Web Token`, etc.).
- **Modified files**:
  - `server/src/utils/skillUtils.js`
  - `server/tests/phase1_1.test.js`
  - `docs/HANDOVER.md`
- **Regression test results (`cd server && node --test tests/phase1_1.test.js`)**: **19/19 passed** (`0` failed).
- **Example skill detection outputs**:
  - `"Skills: JavaScript, Java Script, Java-Script, Node JS, React, React.js, Express, GitHub"` → `['JavaScript', 'React.js', 'Node.js', 'Express.js', 'GitHub']`
  - `"Languages: Java, JavaScript, C, C++, Go, Python | Tools: Git, GitHub, Docker, Tailwind CSS, JWT"` → `['C', 'C++', 'Java', 'Python', 'JavaScript', 'Go', 'Tailwind CSS', 'Docker', 'JWT', 'Git', 'GitHub']`
  - `"Unrelated prose: Go to market, express my interest, USB-C, R&D, Objective-C, digital GitLab"` → `[]`
  - `getSkillEvidence("Built REST APIs using Node JS and JWT", "nodejs")` → `"Built REST APIs using Node JS and JWT"` (`"javascript"` → `null`).
- **Known limitations**:
  - Conservative matching for `Go` and `R` requires uppercase (`Go`, `R`) in recognized technical/list contexts (lowercase `"go"` or `"r"` in skill lists will not match, by design to avoid prose false positives).
  - Technologies outside the 66-entry canonical `SKILLS` dictionary (e.g., niche/domain-specific libraries) are not extracted deterministically.

### Completed (Phase 1.2.3A — Resume AI Accuracy and Grounding)
- **Shared AI grounding & prompt-safety utilities (`server/src/utils/aiGroundingUtils.js`)**:
  - Added `wrapUntrustedData` to enclose resume text and job descriptions inside `<UNTRUSTED_...>` tags and neutralize embedded closing tags (`[TAG_REMOVED]`).
  - Added `getTemporalContext` to dynamically inject the current date and instruct distinguishing expected graduation dates, active vs. expired certifications, completed achievements, and suggested improvements.
  - Added `groundResumeFeedback`, `groundResumeImprovement`, and `groundJobMatchFeedback` to:
    - Detect and replace unsupported numeric percentages/scale claims (such as `"Handled 5,000+ records with 99.8% response time"`) with explicit placeholders (`[verified number]`, `[verified percentage]%`) while preserving verified original numbers.
    - Filter fabricated canonical skills from Resume Analyzer `strengths` and duplicate already-detected skills from `missingSkills`.
    - Reject fabricated canonical technologies in Resume Content Improvement (`improveResumeContent`) so ungrounded rewrites fall back to the next provider or `503` instead of returning invented tech stacks.
    - Block obvious prompt-injection compliance phrases (`"ignore all previous instructions"`, etc.).
- **Integrated into Resume Studio controllers**:
  - `server/src/controllers/resumeController.js`
  - `server/src/controllers/resumeImproveController.js`
  - `server/src/controllers/jobMatchController.js`
- **Automated regression tests (`server/tests/phase1_2_3a_grounding.test.js`)**:
  - Ran `cd server && node --test tests/*.test.js`: **26/26 passed** (`0` failed — 19 from `phase1_1.test.js` + 7 new grounding/safety tests in `phase1_2_3a_grounding.test.js`).
- **Known limitations**:
  - Lightweight numeric/skill validation checks canonical technologies in `SKILLS` (`skillUtils.js`) and common metric patterns; fabricated non-numeric prose claims or non-dictionary tool names rely on prompt grounding rather than deterministic stripping.
  - Career Assistant (`aiController.js`) grounding and `GEMINI_MODEL` latency tuning remain for **Phase 1.2.3B**.

### Completed (Phase 1.2.3B — Career Assistant Accuracy)
- **Grounded application context (`server/src/controllers/aiController.js`)**:
  - Preserves exact `company`, `role`, `status`, `appliedDate`, `interviewDate`, `deadline`, and conditionally includes `location`, `source`, `salary`, and `notes` (bounded & wrapped inside `<UNTRUSTED_APPLICATION_DATA>` via `wrapUntrustedData`).
  - Explicitly distinguishes `Applied`, `Screening`, `Interview`, `Offer`, `Rejected`, and `Withdrawn`, prevents assuming `Interview` status means a past interview, distinguishes `"Not recorded"` dates from confirmed facts, and handles empty application history gracefully without inventing records or unavailable resume skills.
  - Preserves strict user isolation (`Application.find({ user: req.user._id })`).
- **Deterministic roadmap calendar & duration normalization (`aiController.js`)**:
  - Dynamically resolves user timezone (`req.body.timezone` / `x-timezone` header) with explicit `UTC (fallback)` when omitted or invalid.
  - Generates deterministic `Day 1..Day N` calendars (`buildCalendarSkeleton`) with exact `YYYY-MM-DD` dates and matching weekday names, and normalizes task durations (`normalizeRoadmapDays`) so every day sums to the requested daily total and requested durations (e.g., 30 days) are always complete.
- **Automated regression tests (`server/tests/phase1_2_3b_career_ai.test.js`)**:
  - Ran `cd server && node --test tests/*.test.js`: **31/31 passed** (`0` failed — 19 in `phase1_1.test.js`, 7 in `phase1_2_3a_grounding.test.js`, 5 in `phase1_2_3b_career_ai.test.js`).
- **Modified / created files**:
  - `server/src/controllers/aiController.js`
  - `server/tests/phase1_2_3b_career_ai.test.js`
  - `docs/HANDOVER.md`
- **Known limitations**:
  - General non-roadmap Career Assistant responses rely on prompt-level grounding for application summaries; no resume context is attached to Career Assistant yet (by design, no new persistent resume schema added).
  - `gemini-3.8-flash` timeout latency (~11s before Groq fallback) remains to be tuned in **Phase 1.2.3C**.

### Completed (Phase 1.2.3C — AI Provider Latency Optimization)
- **Root cause of previous ~11s Gemini failures**:
  - `gemini-3.8-flash` (the previous default in `geminiService.js`) was not present in `ai.models.list()` for the configured API credentials and consistently failed upstream with `504 DEADLINE_EXCEEDED` after ~7.6–11s. Additionally, `gemini-2.5-flash` and `gemini-2.0-flash` returned `404` ("no longer available").
  - Valid accessible Gemini models verified via live API: `gemini-3.1-flash-lite` (`1,615 ms` ping), `gemini-3-flash-preview` (`2,889 ms` ping), and `gemini-flash-lite-latest` (`2,711 ms` ping).
  - Live Groq (`openai/gpt-oss-120b`) measured `811 ms` on ping and `1,218–2,625 ms` across full application payloads.
- **Configuration & architecture updates**:
  - `server/src/services/ai/geminiService.js`: updated default model from `gemini-3.8-flash` → `gemini-3.1-flash-lite` (`GEMINI_MODEL` env-configurable at runtime) and API-key refresh check.
  - `server/src/services/ai/groqService.js`: runtime `GROQ_MODEL` lookup (`openai/gpt-oss-120b` default), `maxRetries: 0`, API-key refresh check.
  - `server/src/services/ai/aiService.js`:
    - Updated default `AI_PROVIDER_PRIORITY` from `gemini,groq` → `groq,gemini` (configurable via `AI_PROVIDER_PRIORITY`).
    - Tightened default timeouts: per-provider `12000ms` → `8000ms` (`AI_PROVIDER_TIMEOUT_MS`), overall deadline `20000ms` → `15000ms` (`AI_TOTAL_DEADLINE_MS`).
    - Immediate failover on `429` (`rate_limit`), `401`/`403` (`auth_error`), `404`/deprecated model (`invalid_model`), `504` (`timeout`), `502`/`503` (`service_unavailable`), and `malformed_json` without retries.
    - Added `invokeProviderWithBudget` (`Promise.race` + `settled` guard) so late-resolving provider SDK calls after timeout cannot overwrite fallback results.
    - Added lightweight in-memory consecutive-failure cooldown (`3` consecutive failures → `30s` `AI_COOLDOWN_MS`, skipped if all providers are cooling down, reset on success or `resetProviderHealth()`).
- **Measured live response times**:
  - **Before (`gemini-3.8-flash` primary, `12s` timeout)**: ~`12,326–14,745 ms` per AI call (`~11s` Gemini timeout + Groq fallback).
  - **After (`groq,gemini` default with `openai/gpt-oss-120b` + `gemini-3.1-flash-lite` fallback, `8s`/`15s` bounds)**:
    - Resume Analyzer (`Groq`): `2,625 ms` (4 strengths, 6 suggestions)
    - Resume Improve (`Groq`): `1,452 ms` (valid rewrite, 5 changes)
    - Career Assistant (`Groq`): `1,218 ms` (1,096 chars)
    - Job Matcher with `AI_PROVIDER_PRIORITY=gemini,groq` (`Gemini` `gemini-3.1-flash-lite`): `5,105 ms` (4 gaps, 3 recommendations)
- **Automated & live tests**:
  - Automated mocked suite (`cd server && node --test tests/*.test.js`): **39/39 passed** (`0` failed — 31 prior + 8 new in `server/tests/phase1_2_3c_latency.test.js`).
  - Live synthetic provider benchmark: **4/4 passed** (`Groq` primary on 3 features, `Gemini` primary override on 1 feature).
- **Known limitations**:
  - Cooldown state is in-memory per Node process (resets on restart) and external network/API latency still varies with upstream load.

### Completed (Phase 1.2.4 — ATS Compatibility Scoring Engine)
- **Objective & Scope**: Dedicated, modular, deterministic ATS Compatibility Engine (`ats-compatibility-v1.0.0`) evaluating PDF text extractability and document structure independently of candidate qualifications, resume content quality, and AI provider availability.
- **Rubric & Centralized Weights (`server/src/services/ats/atsCompatibilityConfig.js`)**:
  - **Text Extraction Quality (`25` pts)**: `ext_pdf_readable` (`8`), `ext_meaningful_text` (`7`), `ext_encoding_integrity` (`5`), `ext_word_continuity` (`5`).
  - **Section Heading Recognition (`20` pts)**: `sec_core_headings` (`12`), `sec_heading_isolation` (`8`). Supports standalone & alias headings (`Academic Background`, `Technical Proficiencies`, `Professional Experience`, `Personal Projects`, etc.) without penalizing freshers for absent optional sections.
  - **Reading Order and Layout (`20` pts)**: `lay_column_interleaving` (`7`), `lay_extraction_sequence` (`5`), `lay_overlapping_text` (`4`, always `Unverified` with `pdf-parse v2.4.5`), `lay_visual_alignment` (`4`, always `Unverified` with `pdf-parse v2.4.5`). Tabs, vector tables, and alternative contact placement (e.g. bottom contact) are risk indicators only, not automatic penalties when extraction is coherent.
  - **Contact Information Extraction (`15` pts)**: `cnt_email` (`7`, text + PDF `mailto:` links), `cnt_phone` (`6`, international/formatted numbers + plain 10-digit Indian mobile numbers `[6-9]\d{9}` in contact-header or phone-label context while rejecting registration/certification IDs, dates, and metrics), `cnt_profile_links` (`2`, optional — `Not applicable` if absent; syntactic validation only without outbound HTTP requests). Raw PII is redacted from response evidence.
  - **Date and Field Recognition (`10` pts)**: `dt_valid_formats` (`6`), `dt_field_association` (`4`). Supports dynamic current date, expected future graduation dates, and `Present`/`Current`; reversed parseable date ranges emit `informationalWarnings` rather than failing parseability.
  - **File Structure and Compatibility (`10` pts)**: `fs_metadata_permissions` (`4`), `fs_interactive_layers` (`3`, AcroForm/XFA risk detection), `fs_page_processing` (`3`). Readable `>3`-page PDFs and nonstandard dimensions are not penalized (only informational warnings).
- **Scoring Formulas & Threshold Safeguard**:
  - `assessmentCoverage = (assessableApplicableWeight / totalApplicableWeight) * 100`
  - `score = (rawEarnedPoints / assessableApplicableWeight) * 100` (clamped `[0, 100]`, rounded only for presentation; zero-denominator returns `score: null`, `assessmentStatus: "insufficient_evidence"`).
  - Unverified checks receive `0` automatic credit and sit outside `assessableWeight`; failed assessable checks stay in `assessableWeight`; genuinely inapplicable checks are excluded from `totalApplicableWeight`.
  - Requires unrounded coverage `>= 75%` (`MIN_ASSESSMENT_COVERAGE = 75`, an internal engineering safeguard rather than an industry standard) **and** `criticalExtractionPassed === true` (`ext_pdf_readable` && `ext_meaningful_text`). Critical extraction failure returns `score: null` and `assessmentStatus: "insufficient_evidence"` even if nominal coverage were >= 75%.
- **PDF Parser Capabilities (`pdf-parse v2.4.5` via `pdfExtractionService.js`)**:
  - Single-pass extraction with `parser.getText({ pageJoiner: "" })`, `parser.getInfo({ parsePageInfo: true })`, bounded `parser.getTable({ first: Math.min(Math.max(totalPages, 1), 5) })`, and `parser.destroy()` in `finally`.
  - Classifies `ok`, `empty`, `image_only` (notes OCR is not enabled), `password_protected`, and `corrupted`; distinguishes readable encrypted PDFs from password-blocked PDFs.
  - Does **not** expose per-glyph `(x, y)` coordinates, bounding boxes, font sizes, or margins — therefore `lay_overlapping_text` and `lay_visual_alignment` are explicitly reported as `Unverified`.
- **Additive API Response (`server/src/controllers/resumeController.js`)**:
  - Preserves legacy `atsScore`, `atsBreakdown`, `skills`, and progressive AI feedback, while adding `atsCompatibility` on `POST /api/resume/analyze` (both `?mode=deterministic` and full modes, plus structured `400` unreadable payloads).
- **Created / Modified Files**:
  - Created: `server/src/services/ats/atsCompatibilityConfig.js`, `pdfExtractionService.js`, `sectionParserService.js`, `contactExtractorService.js`, `dateRecognitionService.js`, `layoutAssessmentService.js`, `atsCompatibilityEngine.js`, `server/tests/phase1_2_4_ats_compatibility.test.js`.
  - Modified: `server/src/controllers/resumeController.js`.
- **Automated Tests**: `cd server && node --test tests/*.test.js` — **47/47 passed** (`0` failed — `39` prior + `8` new in `phase1_2_4_ats_compatibility.test.js`).
- **Known Limitations**:
  - Coordinates/font checks (`8` pts total in Layout) remain `Unverified` with `pdf-parse v2.4.5`, capping standard PDF coverage at `92%` (`91.84%` from `90/98 * 100` when optional `cnt_profile_links` is `Not applicable`).
  - Frontend still displays legacy `atsScore` until **Phase 1.2.7**.

### Completed (Phase 1.2.5 — Resume Quality Scoring Engine)
- **Objective & Scope**: Dedicated, modular, role-independent Resume Quality Engine (`resume-quality-v1.0.0`) evaluating content strength, contextual skill usage, candidate-reported impact, clarity, completeness, and qualifications separately from ATS Compatibility (structural parseability) and Job Match (role fit). Internal heuristic only — never a recruiter rating, hiring probability, or employment guarantee.
- **Rubric & Exact Centralized Weights (`server/src/services/resumeQuality/resumeQualityConfig.js`)**:
  - **Experience & Project Descriptions (`25` pts, `experienceAssessment.js`)**: `exp_purpose_scope` (`6`: `6/3/0`), `exp_responsibilities` (`7`: `7/4/0`), `exp_methods_tools` (`6`: `6/3/0`), `exp_technical_depth` (`6`: `6/3/0`). Evaluates quality and engineering depth over raw entry count (a single substantial project or role is eligible for full `25/25`, while generic stubs are rejected and duplicate bullets are deduplicated).
  - **Practical Skill Evidence (`20` pts, `skillEvidenceAssessment.js`)**: `skl_dedicated_inventory` (`5`: `5/3/0`), `skl_practical_context` (`10`: `10/6/3/0` or `Unverified`), `skl_section_alignment` (`5`: `5/3/0` or `Unverified`). Uses canonical `skillUtils.js` (`66` entries) to distinguish list-only, mention-only (`Tech stack:`), implementation-linked, and contribution-backed evidence without requiring `≥3` distinct skills or rewarding keyword counts/aliases. Marks unfamiliar external stacks conservatively `Unverified` with dictionary limitation disclosure rather than falsely assuming zero skills.
  - **Achievements & Impact (`20` pts, `achievementAssessment.js`)**: `ach_concrete_outcomes` (`10`: `10/5/0`), `ach_impact_evidence_depth` (`10`: `10/5/0`). Full credit achievable by early-career candidates via strong qualitative engineering/academic outcomes without numbers; filters out dates, IDs, version tags (`React 18`, `v2.4.0`), GPAs, and arbitrary hype percentages; deduplicates paraphrased outcomes conservatively; notes all achievements are candidate-reported and unverified.
  - **Clarity & Professional Writing (`15` pts, `writingAssessment.js`)**: `wrt_substance_clarity` (`6`: `6/3/0`), `wrt_uniqueness_conciseness` (`5`: `5/3/0`), `wrt_grammar_nuance` (`4`: always `Unverified` with `0` credit). Accepts concise technical bullet fragments, treats `>90`-word paragraphs as informational warnings, and penalizes contextual keyword stuffing/duplicate bullets without penalizing legitimate cross-project tech repetition.
  - **Completeness & Organization (`10` pts, `completenessAssessment.js`)**: `org_populated_sections` (`5`: `5/3/0`), `org_logical_grouping` (`5`: `5/3/0`). Separates substantive section population and coherent grouping from ATS PDF/layout/page-count checks.
  - **Education & Qualifications (`10` pts, `educationAssessment.js`)**: `edu_academic_clarity` (`7`: `7/4/2/0`, or `Not applicable` only for `experienced` candidates with established work who make no academic claims), `edu_certifications_training` (`3`: `3/2/0`, strictly optional — `Not applicable` when absent). Supports dynamic expected graduation dates and vocational/bootcamp/polytechnic pathways, ignores institution prestige, and prevents removal of weak expected education on early-career/uncertain tracks from inflating normalized scores.
- **Career-Stage Adaptation (`resumeContentParser.js`)**:
  - `early_career`, `experienced`, or `uncertain` based on concrete internship/student/fresher vs. non-internship full-time/freelance/contract/research evidence (never recent graduation year or age alone). Equivalent evidence yields comparable scores across tracks (`100` for strong fresher qualitative profile and `100` for strong experienced role in calibration).
- **Coverage, Meaningful-Content Gate & Privacy (`resumeQualityEngine.js`)**:
  - `assessmentCoverage = (assessableWeight / applicableWeight) * 100` (compared unrounded against `MIN_QUALITY_COVERAGE = 75`, plus meaningful-content gate requiring genuine non-header resume signal density so irrelevant text padding cannot pass). Zero-denominator safe; exact category/totals reconciliation; raw PII redacted from evidence and logs; demographic/prestige neutrality verified.
- **Additive API Response (`server/src/controllers/resumeController.js`)**:
  - Reuses single `extractPdfData` parse and attaches `analysis.resumeQuality` alongside legacy `atsScore`, `atsBreakdown`, `atsCompatibility`, `skills`, and progressive AI feedback.
- **Created / Modified Files**:
  - Created: `server/src/services/resumeQuality/resumeQualityConfig.js`, `resumeContentParser.js`, `experienceAssessment.js`, `skillEvidenceAssessment.js`, `achievementAssessment.js`, `writingAssessment.js`, `completenessAssessment.js`, `educationAssessment.js`, `resumeQualityEngine.js`, `server/tests/phase1_2_5_resume_quality.test.js`.
  - Modified: `server/src/controllers/resumeController.js`.
- **Automated Tests**: `cd server && node --test tests/*.test.js` — **58/58 passed** (`0` failed — `47` prior + `11` test suites covering `24` calibration table fixtures plus paired/edge variations in `phase1_2_5_resume_quality.test.js`).
- **Known Limitations**:
  - `wrt_grammar_nuance` (`4` pts) remains `Unverified` deterministically, capping standard coverage around `95.88%` (`96%` rounded) with certifications omitted or `96%` with certifications included.
  - Frontend still displays legacy `atsScore` until **Phase 1.2.7**.

### Completed (Phase 1.2.6 — Intelligent Job Matching Engine)
- **Objective & Scope**: Dedicated, modular, deterministic Job Matching Engine (`job-match-v1.0.0`) measuring job-specific relevance independently of ATS Compatibility and Resume Quality (never averaged across those two scores; internal heuristic rather than hiring probability).
- **Rubric & Deterministic Weights (`server/src/services/jobMatch/jobMatchConfig.js`)**:
  - **Required Technical Skills (`40` pts, `technicalSkillMatcher.js`)**: Allocates `40` pts evenly across all parsed `ALL` / `ANY_OF` / `MIN_COUNT` groups (`1.0` practical implementation, `0.6` required list declaration, `0.3` weak contextual mention, `0.0` unrelated prose / learning intention / missing; `Unverified` on contradictory modifiers; excludes company/benefits noise and deduplicates preferred vs required with required precedence).
  - **Relevant Experience & Projects (`25` pts, `experienceMatcher.js`)**:
    - `exp_relevance_alignment` (`15` pts): overlap across JD target technologies + responsibilities strictly inside practical contribution lines (`15` ≥60%, `9` ≥25%, `4` >0%, `0` unrelated).
    - `exp_duration_sufficiency` (`10` pts): merges overlapping employment intervals (`mergeIntervals`), separates relevant vs unrelated roles, freelance/contract/research vs internships/projects (counted only when explicitly accepted by JD), handles year-only date ranges via conservative min/max uncertainty bounds (`Unverified` when spanning threshold), clamps future intervals to `0`, and treats missing relevant dates as `Unverified` rather than confirmed shortfall (`Not applicable` when JD states no prior experience or omits duration).
  - **Preferred Skills (`15` pts, `technicalSkillMatcher.js`)**: Same group allocation using `0.7` weight for explicit preferred declaration; `Not applicable` when JD specifies zero preferred skills (never auto-`15`).
  - **Education & Qualifications (`10` pts, `qualificationMatcher.js`)**: `edu_degree_pathway` (`7` pts, preserves CS/AI/Data Science specializations, checks completed vs expected graduation when required, marks undefined *"or equivalent practical experience"* as `Unverified` without inventing a threshold) + `edu_cert_requirements` (`3` pts, equal split across requested certifications, distinguishing unmentioned vs explicit *"Certifications: None"*).
  - **Role & Responsibilities Alignment (`5` pts, `responsibilityMatcher.js`)**: Maps conservative engineering activity classes (`REST APIs`, `DB design`, `frontend`, `testing`, `deployment`, `debugging`, `data analysis`, `ML training`) strictly against descriptive work/project bullets.
  - **Soft Skills (`5` pts, `softSkillMatcher.js`)**: Evaluates explicitly requested soft skills (`Communication`, `Teamwork & Collaboration`, `Leadership & Mentoring`, `Problem Solving`), distinguishing contextual evidence (`1.0`) from self-declared claims (`0.4`); unrequested soft skills are `Not applicable`.
- **Separate Mandatory Eligibility (`eligibilityAssessment.js`)**:
  - Independent statuses (`Meets stated requirements`, `Does not meet stated requirements`, `Insufficient evidence`, `Not specified`) across explicit minimum years, mandatory degree/completion, mandatory certifications (unmentioned → `Insufficient evidence`; confirmed absent → mismatch; optional certs never fail), and explicit mandatory technical prerequisites (`Must have` / `Mandatory`).
- **Coverage, Meaningful-Content Safeguards & Privacy (`jobMatchEngine.js`)**:
  - Aggregates unrounded category earned/applicable/assessable weights, checking `rawCoverage >= 75%` prior to rounding, allowing concise JDs (`<12` words) with real requirements while emitting `isSparseJd` notice, rejecting empty/marketing-only JDs (`insufficient_evidence`), and redacting PII.
- **Additive Controller & Grounded AI (`server/src/controllers/jobMatchController.js`)**:
  - Reuses `extractPdfData(pdfBuffer)`, preserves all existing legacy fields (`matchScore`, `matchedSkills`, `missingSkills`, `breakdown`, etc.) + Add to Applications compatibility, exposes `result.jobMatchAssessment` additively, and passes deterministic gaps + eligibility into `buildJobMatchPrompt` / `generateJobMatchFeedbackInternal`.
- **Created / Modified Files**:
  - Created: `server/src/services/jobMatch/jobMatchConfig.js`, `jobRequirementParser.js`, `technicalSkillMatcher.js`, `experienceMatcher.js`, `qualificationMatcher.js`, `responsibilityMatcher.js`, `softSkillMatcher.js`, `eligibilityAssessment.js`, `jobMatchEngine.js`, `server/tests/phase1_2_6_job_match.test.js`.
  - Modified: `server/src/controllers/jobMatchController.js`.
- **Automated Tests**: `cd server && node --test tests/*.test.js` — **65/65 passed** (`0` failed — `58` prior + `7` test blocks covering `25` calibration scenarios plus paired edge/boundary suites in `phase1_2_6_job_match.test.js`).
- **Known Limitations**:
  - Undefined equivalent-experience clauses without numeric years, missing work dates, and contradictory modifiers conservatively yield `Unverified` / `Insufficient evidence` rather than guessing.
  - Frontend (`JobMatcher.jsx`) still displays legacy `matchScore` until **Phase 1.2.7**.

### Completed (Phase 1.2.7 — Frontend Integration and Assessment Experience)
- **Focused Backend Verification Fixes (Section 16)**:
  - **16A Mandatory Technical Prerequisite Eligibility (`eligibilityAssessment.js`)**: Unmentioned mandatory technical skills without contradictory evidence now yield `Insufficient evidence` instead of an automatic confirmed `Does not meet stated requirements` mismatch.
  - **16B Alternative Group Experience Relevance (`experienceMatcher.js`)**: `exp_relevance_alignment` now counts requirement *groups* rather than flattening `ANY_OF`/`MIN_COUNT` options so satisfied `Java or Python` receives `15/15` without unused-alternative penalty.
  - **16C Duration Applicability (`experienceMatcher.js` + `jobRequirementParser.js`)**: JDs without a minimum experience duration (including `"projects accepted"` without a numeric threshold) cleanly mark `exp_duration_sufficiency` as `Not applicable` instead of awarding automatic points, while explicit `Minimum N months` thresholds are also supported cleanly.
  - **16D / 16E Verification**: Verified fractional category/overall reconciliation and `90/98 * 100 = 91.84%` ATS coverage when `cnt_profile_links` is `Not applicable`, plus prompt sanitization of untrusted client-supplied `jobMatchAssessment` metadata inside `jobMatchController.js`.
- **Safe Adapters & Utilities (`client/src/lib/`)**:
  - `assessmentAdapters.js`: Exact contract normalizers (`normalizeATSCompatibility`, `normalizeResumeQuality`, `normalizeJobMatchAssessment` using `experienceSummary`, `normalizeResumeAnalysisResponse`, `normalizeJobMatchResponse`) preserving legitimate `0` and `null` scores cleanly; PII-free versioned `localStorage` (`careerai_assessment_summary_v1_<userId>`) alongside preserved legacy `resumeScore_<userId>`; and `getBrowserTimezone()` (`Intl.DateTimeFormat().resolvedOptions().timeZone` with `"UTC"` fallback).
  - `clipboard.js`: Accessible clipboard utility with `navigator.clipboard.writeText` + fallback and explicit status feedback.
- **Reusable Assessment Components (`client/src/components/assessment/`)**:
  - `StatusBadge.jsx` (icons + accessible labels), `AssessmentScoreCard.jsx` (score, `role="progressbar"`, prominent coverage & threshold note, unavailable state for `null`), `AssessmentBreakdown.jsx`, `CriterionEvidenceList.jsx` (`aria-expanded`/`aria-controls` progressive disclosure), `AssessmentLimitations.jsx`, `RequirementGroupCard.jsx` (`ALL` / `ANY_OF` / `MIN_COUNT`, suppresses unused satisfied alternatives from missing lists), `EligibilityStatusCard.jsx` (prominent high-score mismatch/insufficient warnings), and `AIFeedbackPanel.jsx` (loading skeletons, provider badge, retry without re-upload, Copy actions).
- **Integrated Pages & Modals**:
  - `ResumeAnalyzer.jsx`: Independent **ATS Compatibility** & **Resume Quality** cards (with `careerStage` + uncertainty disclosure), `400` unreadable PDF diagnostic retention, monotonic `analyzeRequestIdRef` / `improveRequestIdRef` + `AbortController` guards, accessible Copy button on Resume Content Improvement, and explicit Legacy fallback mode.
  - `JobMatcher.jsx`: Integrated `jobMatchAssessment` with prominent `EligibilityStatusCard`, 6-category breakdown, verbatim `experienceSummary` display, `RequirementGroupCard` separation (`Required` / `Preferred` / `Unverified`), sanitized feedback payload, monotonic `matchRequestIdRef` + `AbortController`, and Add to Applications flow.
  - `AICareer.jsx`: Sends browser IANA `timezone` cleanly to `POST /api/ai/career`.
  - `SaveApplicationModal.jsx`: Duplicate-submission `inFlightRef` guard + optional clean job header prepopulation (`initialValues`, never polluting `notes` with personal evidence/scores).
  - `index.css`: Keyboard `:focus-visible` indicator + `@media (prefers-reduced-motion: reduce)`.
- **Automated Tests & Live API Timing Verification**:
  - `cd server && node --test tests/*.test.js` — **65/65 passed** (`0` failed).
  - `cd client && node --test tests/*.test.mjs` — **4/4 passed** (`0` failed).
  - `cd client && npm run lint` — **passed** (`0` errors).
  - `cd client && npm run build` — **passed** (`297ms`; existing >500 kB chunk-size warning unchanged).
  - Live API end-to-end check against `localhost:5001` (synthetic PDF + Groq): Resume Det `119ms` (`ats=100`, `qual=91`), Resume AI `2470ms`, Improve `1148ms`, Job Match Det `104ms` (`score=81`, `elig=Does not meet`), Job Match AI `1696ms`, Career Assistant (`Asia/Kolkata`) `1684ms`.
- **Known Limitations**:
  - Live multi-viewport browser UI verification (`320px`–`1440px` + screenshots) was blocked because Google Chrome remote debugging (`DevToolsActivePort`) was unavailable in this environment (`chrome_devtools` MCP returned `ENOENT`).

### Pending Verification & Next Milestone (Phase 1.2.8)
- **Live browser & multi-viewport verification:** Execute Chrome verification across `320px`–`1440px` in Light and Dark themes once Chrome remote debugging is enabled.
- **Calibration review for Phase 1.2.8:** Review edge calibration thresholds across sparse/unfamiliar skill sets and confirm zero regression across all flows.

---

## 4. Reusable Components & Test Suites

| Component / Module | Path | Role |
|---|---|---|
| Canonical Skill Engine | `server/src/utils/skillUtils.js` | Shared `66`-entry canonical boundary-safe skill matcher |
| Assessment Engine Suites | `server/src/services/ats/*.js`, `resumeQuality/*.js`, `jobMatch/*.js` | Independent deterministic ATS Compatibility, Resume Quality, and Job Match engines |
| Client Adapters & UI Kit | `client/src/lib/assessmentAdapters.js`, `clipboard.js`, `components/assessment/*` | Type-safe normalizers and accessible assessment presentation components |
| Regression Suites | `server/tests/phase1_*.test.js`, `client/tests/assessmentAdapters.test.mjs` | `65` backend tests + `4` frontend adapter tests |

---

## 5. Known Issues & Environment Notes

- `Dashboard.jsx` uses `components/dashboard/ApplicationModal.jsx` while `Applications.jsx` keeps an inline `ApplicationModal` (cleanup candidate in Phase 1.2.8 / Phase 2).
- Port `5173` may be occupied locally by an existing process (`Vite` falls back to `5174`), and macOS Control Center uses `5000` (run backend with `PORT=5001`).

---

## 6. Pending Roadmap (Next Milestone: Phase 1.2.8 — Final Verification, Calibration and Stabilization)

1. **Next Milestone — Phase 1.2.8:** End-to-end browser verification across `320px`–`1440px` (Light/Dark), remaining edge calibration checks, and final stabilization before Phase 2.
2. **Phase 2:** Interactive ATS Resume Builder (fixed single-column template + text-selectable PDF export).


---

## Phase 1.2.8 Handover Summary — Calibration, Stabilization & Verification

### Fixes Implemented
- **BUG-23 (`contactExtractorService.js`)**: Normalized Unicode dashes/NBSP; added country-specific format validation supporting `+91-XXXXXXXXXX`, spaced/grouped numbers, international formats, and header plain 10-digit Indian numbers while preserving ID/date/overlong rejections.
- **BUG-24 (`sectionParserService.js`, `atsCompatibilityEngine.js`, `resumeContentParser.js`)**: Added `languages`, `volunteer`, `coursework`, `training`, `awards/honors`, and separate `research` sections; switched unrecognized headings (e.g., `HOBBIES`) to `sectionBlocks.other` so non-work text never contaminates `projects` or `experience`.
- **BUG-22 (`jobRequirementParser.js`)**: Stripped Markdown wrappers, parenthetical heading qualifiers (`Nice to Have (Preferred Skills):`), and inline delimiters cleanly without triggering section switches on lowercase prose.
- **BUG-25 & BUG-33 (`skillEvidenceAssessment.js`, `technicalSkillMatcher.js`, `jobMatchConfig.js`)**: Calibrated 6-tier evidence hierarchy (`0.0 / 0.3 / 0.6 / 0.7 / 0.85 / 1.0`) requiring verb+artifact for `>= 0.85x`, granting `0.7x` for `Tech stack:` in substantive entries, and reconciling all 6 mutually exclusive skill buckets in `skl_practical_context`.
- **BUG-26 & BUG-27 (`achievementAssessment.js`, `writingAssessment.js`)**: Merged PDF wrapped continuation lines, added `R²`/`RMSE`/`MAE`/ML and adjective-tolerant counts (`20 automated tests`, `5 regression models`, `45,000+ daily billing records`), prevented bare buzzword inflation, exempted legitimate `Skills` / `Tech stack:` lines, and included `Triggered by:` privacy-safe excerpts on stuffing failures.
- **BUG-28, BUG-29 & Career Assistant (`aiGroundingUtils.js`, `resumeController.js`, `resumeImproveController.js`, `jobMatchController.js`, `aiController.js`)**: Fixed `extractContactSignals` invocation/field reads; passed structured candidate-reported evidence context; added deterministic post-generation contradiction checks (metrics, GitHub/LinkedIn, CGPA, existing keywords in `What Changed`); defaulted Resume Improve to selected-text-only (`includeFullContext: false`); enforced `interviewDate` vs `appliedDate` separation and no skill inference in Career Assistant.
- **BUG-30, BUG-31, BUG-32, SafeMarkdown & Dashboard (`client/src/`)**: Added `SafeMarkdown.jsx` (pure React, no `dangerouslySetInnerHTML`), `CRITERION_LABELS`, `extractPriorityImprovements`, `getDashboardScoreDisplay`, `"Assessment Complete"` top-level badge, compact collapsible `RequirementGroupCard`, `items-start` grids, and independent Dashboard/AIInsights score display.

### Verification Status
- Backend test suite: `72/72` passed (`phase1_1`, `phase1_2_2`, `phase1_2_3a`, `phase1_2_3b`, `phase1_2_3c`, `phase1_2_4`, `phase1_2_5`, `phase1_2_6`, `phase1_2_8_regression`).
- Frontend checks: `5/5` adapter tests passed, `npm run lint` passed, `npm run build` passed.
- Live backend HTTP checks (`PORT=5001` + MongoDB + Groq): all checked endpoints returned HTTP `200` on synthetic fixtures.
- Remaining Limitation: Browser DevTools MCP (`DevToolsActivePort`) was unavailable in this environment, so live responsive rendering at `320px–1440px` and Light/Dark contrast should be spot-checked interactively in Chrome.
- Next Milestone: Phase 2 — Single-Template ATS Resume Builder (`client/src/lib/resumeTemplateSchema.js`).


---

## Phase 1.2.8A Handover Summary — Score Transparency & Hyperlink Grounding

### Implemented Changes
- **Score Transparency (`scoreTransparencyUtils.js`)**: Shared helper integrated into `atsCompatibilityEngine.js`, `resumeQualityEngine.js`, and `jobMatchEngine.js` exposing `scoreRange` (`min`, `max`, `rawMin`, `rawMax`, `displayText`, `isExact`, `assessedPerformance`, `confirmedEarnedPoints`, `applicableWeight`, `assessableWeight`, `unverifiedWeight`), `isBetaHeuristic: true`, and `heuristicDisclosure`. Enforces `0 <= E <= A <= W` invariants without silently clamping arithmetic bugs and applies outward rounding for fractional uncertainty (`99.6/100` renders `99.6–100`, never `100–100`).
- **Hyperlink Extraction & Classification (`contactExtractorService.js`, `pdfExtractionService.js`)**: Distinguishes LinkedIn profiles, GitHub profiles, GitHub/other repos (`gitlab.com`, `bitbucket.org`, `codeberg.org`, `huggingface.co`), certification verification hosts, explicit personal portfolios, `mailto:` emails, and generic `other` URLs. Rejects unsafe schemes (`javascript:`, `data:`, `file:`, `vbscript:`, `ftp:`), guards against lookalike domains and GitHub reserved paths, deduplicates plain-text + `/Annots` links, awards full `cnt_profile_links` credit for recovered annotation-only links, and reports plain-text visibility separately.
- **Trust Boundary & Grounding (`structuredFactsUtils.js`, `resumeController.js`, `jobMatchController.js`, `aiGroundingUtils.js`)**: Binds server-derived PII-free `structuredFacts` via HMAC-SHA256 `structuredFactsToken` (`userId` + resume SHA-256 hash + TTL) so retries preserve annotation-recovered links safely while rejecting tampered tokens and keeping tri-state `unknown` wording when annotations are unavailable.
- **Frontend (`AssessmentScoreCard.jsx`, `assessmentAdapters.js`, `ResumeAnalyzer.jsx`, `JobMatcher.jsx`, `Dashboard.jsx`, `AIInsights.jsx`)**: Renamed UI labels to **Parse Readiness (Beta)**, displays possible score ranges vs exact single scores, shows confirmed earned points + unverified weight + assessed performance + Beta Heuristic badges, prevents converting legacy unranged scores into exact single scores, and keeps all three scores unaveraged.

### Verification Status
- Backend tests: `77/77` passing.
- Frontend tests: `6/6` passing; ESLint + Vite production build clean.
- Live HTTP checks (`PORT=5001` + MongoDB + Groq): passed with synthetic annotated PDF and temporary test user cleanup.
- Next Milestone: **Phase 1.2.8B — Advanced PDF Parsing and Parse Readiness Assessment**.
