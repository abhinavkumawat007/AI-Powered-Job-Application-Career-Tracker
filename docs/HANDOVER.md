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


---

## Phase 1.2.8B Handover Summary — Advanced PDF Parsing and Parse Readiness (`ats-compatibility-v1.4.0`)

### Implemented Changes
- **Unified Single-Parse Geometry & Operator Extraction (`server/src/services/ats/pdfExtractionService.js`)**: Reuses the existing `PDFParse` instance (`await parser.load()`) with zero new npm dependencies to collect page-level operator classification (`image_only`, `vector_outlined`, `blank`, `short_text`, `text`, `unknown`) and viewport-transformed (`viewport.transform * item.transform`) text coordinates, ascent/descent, and page rotation in request-scoped memory (destroyed in `finally`), bounded at `MAX_LAYOUT_SCAN_PAGES = 10`, `MAX_TEXT_ITEMS_PER_PAGE = 6000`, and `MAX_TOTAL_TEXT_ITEMS = 30000`.
- **Coordinate Layout & Boundary Analysis (`server/src/services/ats/layoutAssessmentService.js`)**: Implements superscript/subscript-aware line grouping, running header/footer flagging, coordinate-based kerning word-split detection, stream-adjacency column/table reading-order analysis (distinguishing clean 2-column, full-width headings, and row-major tables from interleaved columns/headings), bounded sweep-line overlap analysis (`80,000` comparisons cap), and conservative `Text Positioning & Boundary Integrity` (`lay_visual_alignment`). Returns `Unverified` on partial scans (`>10` pages), complex skew/unrotated matrices, or item-limit exceeded documents without awarding automatic points.
- **Coordinate-Backed Structured Field Association (`server/src/services/ats/fieldAssociationService.js`)**: Segments sections cleanly into entries and associates right-aligned dates, adjacent-line dates, multiline degree/project headers, expected graduation markers, and cross-entry date ambiguity warnings without modifying upstream resume text used by Resume Quality or Job Match.
- **ATS Engine & Client Label Updates (`atsCompatibilityConfig.js`, `atsCompatibilityEngine.js`, `client/src/lib/assessmentAdapters.js`)**: Bumped engine version to `ats-compatibility-v1.4.0`, removed `<40` words per-page arbitrary penalty on short legitimate pages, separated `fs_page_processing` from text availability, fixed `sec_core_headings` recognized count, and updated `CRITERION_LABELS.lay_visual_alignment` to `"Text Positioning & Boundary Integrity"`.

### Created & Modified Files
- Created: `server/src/services/ats/fieldAssociationService.js`, `server/tests/phase1_2_8b_pdf_layout.test.js`.
- Modified: `server/src/services/ats/atsCompatibilityConfig.js`, `server/src/services/ats/pdfExtractionService.js`, `server/src/services/ats/layoutAssessmentService.js`, `server/src/services/ats/atsCompatibilityEngine.js`, `server/tests/phase1_2_4_ats_compatibility.test.js`, `client/src/lib/assessmentAdapters.js`, `SCORING_REPORT.md`, `PROJECT_STATUS.md`, `PROJECT_CONTEXT.md`, `docs/HANDOVER.md`.

### Verification Status & Timings
- Backend tests: **89/89 passing** (`cd server && npm test`).
- Frontend tests, lint & build: **6/6** adapter tests passing, ESLint clean (`0` errors), Vite production build passing (`250ms`).
- Observed real PDF benchmark (`private/Abhinav_Kumawat_Resume_Links.pdf`, 1 page, 64 text items): `extractWallMs=48ms` (`pdfTextMs=32`, `pdfInfoMs=5`, `geometryExtractMs=2`, `tableCheckMs=8`), `evalMs=11ms`, Parse Readiness = **`100` (exact)**, coverage **`100%`**.
- Observed synthetic timings: `1p` (`extractWallMs=26ms`, `evalMs=6ms`, score `100` exact / `100%` coverage), `4p` (`extractWallMs=4ms`, `evalMs=1ms`, score `100` exact / `100%` coverage), `11p` (`extractWallMs=3ms`, `evalMs=0ms`, scoreRange `91–100` / `92%` coverage due to `10`-page scan cap).
- Next Milestone: **Phase 1.2.8C — Focused Correctness, Security and Calibration** (`BUG-35`..`BUG-39` and file/readability overlap calibration).


---

## Phase 1.2.8C Handover Summary — Focused Correctness, Security & Calibration (`v1.4.x`)

### Implemented Bug Fixes & Calibrations
- **BUG-37 (`applicationController.js`, `client/src/lib/applicationPayload.js`, `Applications.jsx`, `ApplicationModal.jsx`, `SaveApplicationModal.jsx`)**: Strict schema-aligned field allowlist (`company`, `role`, `jobUrl`, `location`, `salary`, `status`, `appliedDate`, `interviewDate`, `deadline`, `notes`, `source`), recursive `$`/`.` operator rejection, protected key (`_id`, `user`, `owner`, `userId`, `createdAt`, `updatedAt`, `__v`) blocking, strict 24-hex ObjectId checks (`400`), calendar-overflow date rejection, explicit `{ $set }` + `runValidators`, ownership checks (`404` on cross-user), and shared client payload sanitization.
- **BUG-36 (`corsConfig.js`, `app.js`, `server.js`)**: Strict `CORS_ALLOWED_ORIGINS` allowlist validating pure `http://`/`https://` origins (rejecting `*`, credentials, paths, query strings, fragments, and trailing slashes without silent normalization), preserving narrow dev defaults (`localhost` / `127.0.0.1` ports `5173`/`5174`), custom header `x-timezone` preflight support, and fail-closed production handling. Example: `CORS_ALLOWED_ORIGINS=https://app.example.com,https://staging.example.com`.
- **BUG-38 (`scoreTransparencyUtils.js`, `assessmentAdapters.js`, `AssessmentScoreCard.jsx`)**: Enforced `typeof === "number" && Number.isFinite` validation rejecting `null`, `undefined`, `NaN`, `±Infinity`, booleans, arrays, objects, and non-numeric strings before arithmetic while retaining valid `0`, `FLOAT_EPSILON = 1e-6`, outward rounding, and `75%` unrounded coverage safeguards.
- **BUG-35 (`qualificationMatcher.js`, `eligibilityAssessment.js`, `jobRequirementParser.js`)**: Per-entry independent degree evaluation (`parseCandidateEducation`), explicit mandatory discipline mismatch detection (`BA in History` vs `Computer Science` -> `Does not meet`), non-CS mechanical/engineering separation, non-assumed related-field equivalence unless JD states `"or related field"`, missing-discipline `Insufficient evidence`, and preferred degree isolation.
- **BUG-39 (`skillEvidenceAssessment.js`, `technicalSkillMatcher.js`, `resumeQualityConfig.js`)**: Safe sentence/clause splitting preserving `.js` skill tokens, versions, decimals, and `e.g.`/`vs.`; zero `mention_only`/alignment credit for unlinked keyword dumps while keeping substantive `Tech stack:` (`0.7x`) and detailed sentence depth intact. Keyword-soup stress score reduced from `39` (`11/20` practical skills) to `32` (`5/20`).
- **Parse Readiness Calibration (`atsCompatibilityConfig.js` `v1.4.1`, `atsCompatibilityEngine.js`)**: Marks `fs_metadata_permissions` and `fs_page_processing` `Unverified` on unreadable non-password containers (avoiding triple `FAILED` with `ext_pdf_readable`), retaining `FAILED` on password-locked metadata errors and `0`-page containers. Clean 1-page workspace PDF retains `100` exact (`100%` coverage).
- **Job Match Calibration (`jobMatchConfig.js` `v1.4.0`, `jobRequirementParser.js`, `technicalSkillMatcher.js`, `jobMatchEngine.js`, `JobMatcher.jsx`)**: Added conservative verb-object responsibility coverage (full-stack, auth/RBAC, database operations, bug-fixing/maintenance) while preserving strict automated-test rules, plus additive `requiredSkillsSummary` (`totalRequiredGroups`, `groupsWithDetectedEvidence`, `fullySatisfiedGroups`, `partiallySatisfiedGroups`, `practicalEvidenceGroups`, `declarationOnlyGroups`, `missingGroups`, `unverifiedGroups`, `weightedScorePercent`).

### Created & Modified Files
- Created: `server/src/config/corsConfig.js`, `server/src/app.js`, `server/tests/phase1_2_8c_security_calibration.test.js`, `client/src/lib/applicationPayload.js`.
- Modified: `server/src/server.js`, `server/src/controllers/applicationController.js`, `server/src/utils/scoreTransparencyUtils.js`, `server/src/services/ats/atsCompatibilityConfig.js`, `server/src/services/ats/atsCompatibilityEngine.js`, `server/src/services/resumeQuality/resumeQualityConfig.js`, `server/src/services/resumeQuality/skillEvidenceAssessment.js`, `server/src/services/jobMatch/jobMatchConfig.js`, `server/src/services/jobMatch/jobRequirementParser.js`, `server/src/services/jobMatch/qualificationMatcher.js`, `server/src/services/jobMatch/eligibilityAssessment.js`, `server/src/services/jobMatch/technicalSkillMatcher.js`, `server/src/services/jobMatch/jobMatchEngine.js`, `client/src/lib/assessmentAdapters.js`, `client/src/components/assessment/AssessmentScoreCard.jsx`, `client/src/pages/Applications.jsx`, `client/src/pages/JobMatcher.jsx`, `client/src/components/dashboard/ApplicationModal.jsx`, `client/src/components/resume/SaveApplicationModal.jsx`, `client/tests/assessmentAdapters.test.mjs`, `SCORING_REPORT.md`, `PROJECT_STATUS.md`, `PROJECT_CONTEXT.md`, `docs/HANDOVER.md`.

### Verification Status & Limitations
- Automated backend suite: **95/95 passing** (`cd server && npm test`).
- Automated client suite, lint & build: **8/8 passing**, ESLint clean, Vite production build clean.
- Live Express + MongoDB + Groq verification passed across CORS preflight (`5174` + `x-timezone`), application CRUD/authz/validation, Resume Analyzer (`ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`), Job Matcher (`job-match-v1.4.0`), and Career Assistant (`x-timezone: Asia/Kolkata`).
- Browser automation limitation: Headless Chrome DevTools (`DevToolsActivePort`) unavailable on host; interactive UI layout QA remains manual-verification pending in Chrome.
- Next Milestone: **Phase 1.2.8D — Final Acceptance, Documentation and Git Checkpoint**.


---

## Phase 1.2.8D Handover Summary — Final Acceptance, Documentation & Git Checkpoint (`feature/careerai-v2`)

### Implemented Changes & Security Fixes
- **BUG-40 Cross-User Session Isolation (`client/src/services/api.js`, `ResumeContext.jsx`, `AppLayout.jsx`, `Sidebar.jsx`, `Dashboard.jsx`, `ResumeAnalyzer.jsx`, `JobMatcher.jsx`, `AICareer.jsx`)**:
  - Added `subscribeAuthSessionChange` notifications across explicit logout, `401` expiration, and direct account switches; `ResumeContext` increments `sessionEpoch` and runs registered `AbortController` cancellations so late async responses from User A never overwrite User B's state or `localStorage`.
  - Keyed `AppLayout` (`<ErrorBoundary>` + `<Outlet key={sessionEpoch} />`) for clean route resets and namespaced `dismissedCareerNotifications_<userId>`.
- **BUG-41 Auth Validation & Log Hygiene (`server/src/controllers/authController.js`)**:
  - Added strict primitive string validation (`400`), email trimming/lowercasing, raw un-trimmed password checks, `6`-char minimum + `72`-byte UTF-8 bcrypt ceiling across both `register` and `changePassword`, unified `401` login response, `409` duplicate check, and sanitized `safeAuthLog` (`error?.name` / `error?.code` only).
- **Dependency Security Updates (`npm audit fix`, no `--force`)**:
  - `server`: `17` packages updated (`mongoose 9.10.1 -> 9.13.6`, `mongodb 7.6.0 -> 7.9.1`, `multer 2.4.0 -> 2.5.0`, `body-parser 2.3.0 -> 2.4.0`, `follow-redirects 1.16.0 -> 1.16.3`, `ws 8.22.0 -> 8.23.3`, `qs 6.16.0 -> 6.17.2`, `semver 7.8.5 -> 7.8.6`). Runtime (`--omit=dev`): **0 vulnerabilities**; full dev+runtime audit: **`2 moderate`** dev-only (`minimatch` via `nodemon >=3.1.12`).
  - `client`: `20` packages changed (`react-router` / `react-router-dom 7.18.4 -> 7.18.8`, `vite 8.3.0 -> 8.4.4`, `cross-spawn 7.0.6 -> 7.1.2`, `zod 4.6.5 -> 4.6.7`, `source-map-js 1.2.1 -> 1.3.0`, `follow-redirects 1.16.0 -> 1.16.3`, `minimatch 10.2.6 -> 11.0.13`, `semver 6.3.1 -> 6.3.2`). Full & runtime audit: **0 vulnerabilities**.
- **Environment Templates, CI & Documentation**:
  - Fixed `.gitignore` (`!.env.example` under `.env.*`), added placeholder `server/.env.example` and `client/.env.example`, added `.github/workflows/ci.yml` (`Node 22`, `permissions: { contents: read }`, `timeout-minutes: 10`), and rewrote root `README.md`.
- **Scoring Freeze**: Preserved `ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`, and `job-match-v1.4.0` weights and logic untouched.

### Created & Modified Files (Phase 1.2.8D)
- Created: `.github/workflows/ci.yml`, `server/.env.example`, `client/.env.example`, `server/tests/phase1_2_8d_acceptance.test.js`, `client/tests/sessionIsolation.test.mjs`.
- Modified: `.gitignore`, `README.md`, `PROJECT_STATUS.md`, `PROJECT_CONTEXT.md`, `SCORING_REPORT.md`, `docs/HANDOVER.md`, `server/src/controllers/authController.js`, `server/package-lock.json`, `client/package-lock.json`, `client/src/services/api.js`, `client/src/context/ResumeContext.jsx`, `client/src/layouts/AppLayout.jsx`, `client/src/components/layout/Sidebar.jsx`, `client/src/pages/Dashboard.jsx`, `client/src/pages/ResumeAnalyzer.jsx`, `client/src/pages/JobMatcher.jsx`, `client/src/pages/AICareer.jsx`.

### Verification Status & Next Milestone
- Automated backend tests (`cd server && npm test`): **97/97 passing** (`0` failed).
- Automated client suite, lint & build (`cd client && npm test && npm run lint && npm run build`): **9/9 passing**, ESLint clean (`0` errors), Vite `v8.4.4` build passing.
- Live Express + MongoDB + Groq API acceptance: all checks passed (`/api/health`, `/api/auth/*`, `/api/applications/*`, `/api/resume/analyze` + `/feedback`, `/api/resume-improve/improve`, `/api/job-match/match` + `/feedback`, `/api/ai/career` with `x-timezone: Asia/Kolkata`, corrupt & empty PDF rejection `400`).
- Isolated headless Chrome CDP UI acceptance: passed (`1440px`, `1024px`, `768px`, `390px`, Register -> Dashboard, theme toggle, Applications modal, Resume Analyzer upload, Job Matcher upload/matching, Logout -> same-tab User B `BUG-40` isolation, `0` console errors / `0` uncaught exceptions).
- Next Milestone: **Phase 2 — ATS Resume Builder**.


---

## Phase 2.1 Handover Summary — Resume Builder Backend Architecture, Schema & API (`feature/resume-builder`)

### Implemented Architecture & Contracts
- **Model & Template Policy (`server/src/models/Resume.js`, `server/src/config/resumeTemplateConfig.js`)**:
  - Strict Mongoose schema (`strict: "throw"`, `{ _id: false }` subdocuments, unshared factory defaults, compound index `{ user: 1, updatedAt: -1, _id: -1 }`, immutable `user` & `schemaVersion: "resume-builder-v1"`).
  - Enforces `AGENTS.md` Constraint #5: single template `ats-single-column-v1`, `pageSize` (`A4` default, `LETTER`), `fontFamily: "helvetica"`, `accentColor: "#000000"` monochrome, bounded typography/spacing settings, zero remote CSS/fonts.
- **Validation & Security (`server/src/utils/resumeBuilderValidator.js`)**:
  - Rejects protected root fields (`_id`, `id`, `user`, `owner`, `userId`, `revision`, `schemaVersion`, `createdAt`, `updatedAt`, `__v`), `$`/`.`/`__proto__`/`constructor`/`prototype` keys at any depth, malformed/duplicate entry IDs, reserved built-in key collisions in `customSections`, impossible dates / `Present` misuse / conflicting `currentlyWorking` & `currentlyStudying` flags, and unsafe URLs (`javascript:`, `data:`, embedded credentials) while preserving valid programming symbols (`C++`, `Array<T>`, `<=`).
  - Reconciles `sectionMeta` (`order`, `hiddenSections`, `customTitles`): auto-syncs when omitted during custom section add/delete, rejects duplicate/unknown/omitted active keys when explicitly submitted.
- **Service, Controller & Routes (`server/src/services/resumeBuilderService.js`, `resumeBuilderController.js`, `resumeBuilderRoutes.js`, `server/src/app.js`)**:
  - Endpoints mounted under `protect` + route-scoped `express.json({ limit: "256kb" })` before global JSON middleware (`413 PAYLOAD_TOO_LARGE` above 256 KB):
    - `POST /api/resumes` (`201`): empty `{}` or populated draft; returns serialized full resume (`revision: 1`, omits `user`/`__v`).
    - `GET /api/resumes` (`200`): paginated metadata (`page`, `limit <= 50`, `{ updatedAt: -1, _id: -1 }`, `sectionCount` = populated section count) excluding `personalInfo` and full content.
    - `GET /api/resumes/:id` (`200` / `400` / `404`), `PATCH /api/resumes/:id` (`200` / `400` / `404` / `409 REVISION_CONFLICT`), `DELETE /api/resumes/:id` (`200` / `400` / `404`).
  - **PATCH & Concurrency Semantics**: Scalars replace; omitted fields preserve; `personalInfo`, `sectionMeta`, `templateSettings` merge supplied subkeys; arrays replace completely (`[]` clears); no-op normalized PATCH succeeds (`200`, `unchanged: true`) without bumping `revision`; empty PATCH returns `400`; mutations execute atomic `{ _id, user, revision: baseRevision }` CAS `$set` + `$inc: { revision: 1 }`.

### Created & Modified Files (Phase 2.1)
- Created: `server/src/config/resumeTemplateConfig.js`, `server/src/models/Resume.js`, `server/src/utils/resumeBuilderValidator.js`, `server/src/services/resumeBuilderService.js`, `server/src/controllers/resumeBuilderController.js`, `server/src/routes/resumeBuilderRoutes.js`, `server/tests/phase2_1_resume_builder.test.js`.
- Modified: `server/src/app.js`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `docs/HANDOVER.md`.

### Verification Status
- Backend automated tests (`cd server && npm test`): **102/102 passing** (unit + in-memory store Express route tests, zero external DB/AI key required).
- Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): pending final re-run right after doc update (**9/9**, `0` errors).
- Live MongoDB verification: passed (`POST` empty/populated drafts, `GET` metadata list isolation, cross-user `404`, concurrent `Promise.all` `PATCH` yielding one `200` `revision: 2` and one `409 REVISION_CONFLICT`, `413` oversized rejection, `DELETE`).
- Next Milestone: **Phase 2.2 — Interactive Resume Editor**.


---

## Phase 2.2 Handover Summary — Interactive Resume Editor (`feature/resume-builder`)

### Implemented Changes
- **Data Router & Workspace (`client/src/App.jsx`, `client/src/routes/navigation.js`, `client/src/pages/ResumeBuilder.jsx`)**:
  - Migrated `App.jsx` to `createBrowserRouter` + `<RouterProvider />` for `useBlocker` unsaved-changes route protection (cleanly bypassed on explicit logout and expired sessions when `!getAuthToken()`).
  - Connected `ResumeBuilder.jsx` cleanly to `/api/resumes` with zero auto-created drafts on mount, zero auto-copied profile data, synchronous in-flight guards (`savingInFlightRef`, `creatingInFlightRef`, `deletingInFlightRef`), request ID / `activeResumeIdRef` / `sessionEpoch` race protection, and `AUTH_SESSION_EVENT` cleanup.
- **Schema Alignment, Validation & State Architecture (`client/src/lib/resumeTemplateSchema.js`, `resumeBuilderValidation.js`, `resumeEditorState.js`, `client/src/services/resumeBuilderApi.js`)**:
  - Aligned `createEmptyResumeDraft()` and `RESUME_LIMITS` to backend `resume-builder-v1`, keeping single `ats-single-column-v1` template policy (`AGENTS.md` #5).
  - Implemented client pre-save validation (UTF-8 byte ceiling `<= 256 KB` on both draft and PATCH, partial dates + flag checks, HTTP/HTTPS URLs without credentials, duplicate IDs, reserved built-in section collisions, auto-focus to first invalid section) and minimal-diff `buildResumePatchPayload`.
  - Implemented `resumeEditorReducer` + 3-way `reconcileSaveSuccess` preserving mid-save edits/additions/deletions/reordering by stable entry ID and keeping `dirty === true` whenever newer local edits remain.
- **Modular Editor UI (`client/src/components/resumeBuilder/*`)**:
  - `ResumeDraftList.jsx`, `ResumeEditorToolbar.jsx`, `ResumeSectionNav.jsx`, `PersonalInfoEditor.jsx`, `SummaryEditor.jsx`, `TechnicalSkillsEditor.jsx`, `RepeatableEntrySection.jsx` (+ `BulletsEditor`), `SimpleEntryListEditor.jsx`, `CustomSectionsEditor.jsx`, `SectionSettingsModal.jsx`, and `EditorDialogs.jsx` (`UnsavedChangesDialog`, `RevisionConflictModal` with explicit confirm-to-discard checkbox, `ConfirmDeleteModal`).

### Created & Modified Files (Phase 2.2)
- Created: `client/src/services/resumeBuilderApi.js`, `client/src/lib/resumeBuilderValidation.js`, `client/src/lib/resumeEditorState.js`, `client/src/components/resumeBuilder/ResumeDraftList.jsx`, `client/src/components/resumeBuilder/ResumeEditorToolbar.jsx`, `client/src/components/resumeBuilder/ResumeSectionNav.jsx`, `client/src/components/resumeBuilder/PersonalInfoEditor.jsx`, `client/src/components/resumeBuilder/SummaryEditor.jsx`, `client/src/components/resumeBuilder/TechnicalSkillsEditor.jsx`, `client/src/components/resumeBuilder/RepeatableEntrySection.jsx`, `client/src/components/resumeBuilder/SimpleEntryListEditor.jsx`, `client/src/components/resumeBuilder/CustomSectionsEditor.jsx`, `client/src/components/resumeBuilder/SectionSettingsModal.jsx`, `client/src/components/resumeBuilder/EditorDialogs.jsx`, `client/tests/resumeBuilder.test.mjs`.
- Modified: `client/src/App.jsx`, `client/src/routes/navigation.js`, `client/src/lib/resumeTemplateSchema.js`, `client/src/pages/ResumeBuilder.jsx`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `docs/HANDOVER.md`.

### Verification Status
- Backend automated tests (`cd server && npm test`): **102/102 passing**.
- Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **13/13 passing**, ESLint (`0` errors), Vite build clean.
- Isolated Chrome CDP verification passed across Phase 1 Data Router navigation/back/forward, all 10 Resume Builder sections, Section Manager, `Save` (`Rev 2`), `useBlocker` Save & Continue (`Rev 3`), browser reload persistence, `409 REVISION_CONFLICT` recovery (`Rev 4`), Light & Dark `1440px`/`1024px`/`768px`/`390px` layouts, and cross-user Logout -> User B isolation (`0` console errors).
- Next Milestone: **Phase 2.3 — Real-Time Resume Preview**.


---

## Phase 2.3 Handover Summary — Real-Time Resume Preview (`feature/resume-builder`)

### Implemented Changes
- **Shared Pure Preview Model (`client/src/lib/resumePreviewModel.js`)**:
  - Converts `state.draft` deterministically without DOM/React dependencies (future PDF export parity) and never mutates `draft`.
  - Honors `sectionMeta.order`, `hiddenSections`, `customTitles`, repeatable entry orders, `templateSettings` (`A4` default / `LETTER`, margin presets, `fontSize`, `lineSpacing`, `sectionSpacing`, monochrome `#000000` + Helvetica CSS fallback notice).
  - Keeps populated entries visible even with empty headings; omits empty cards/sections; strips unsafe/credentialed URLs from links; preserves `C++`, `Array<T>`, `<=`, and Unicode safely as plain text.
- **Preview UI & Responsive Workspace (`client/src/components/resumePreview/*`, `ResumeEditorToolbar.jsx`, `ResumeSectionNav.jsx`, `ResumeBuilder.jsx`)**:
  - Built `ResumePreviewPanel`, `ResumePreviewToolbar`, `ResumeDocument`, `ResumeHeader`, `ResumeSection`, `ResumeEntry`, `ResumeBulletList`.
  - Uses two `ResizeObserver` loops: outer stage width for `Fit` scale (`Fit`, `75%`, `100%`, `125%`) and inner unscaled `innerFlowRef` content height divided by usable printable page height (`pageSpec.heightPx - marginsPx.top - marginsPx.bottom`) for zoom-independent `Est. N page(s) (approx.)` badges + non-overlapping left-margin `P2~` indicators.
  - Added workspace-width `ResizeObserver` (`>= 900px` enables `Split`, `< 1240px` auto-compacts Section Nav in Split mode, `< 900px` defaults to `Editor` with `Editor | Preview` switcher) without marking drafts dirty or unmounting edits.

### Created & Modified Files (Phase 2.3)
- Created: `client/src/lib/resumePreviewModel.js`, `client/src/components/resumePreview/ResumePreviewToolbar.jsx`, `client/src/components/resumePreview/ResumeHeader.jsx`, `client/src/components/resumePreview/ResumeBulletList.jsx`, `client/src/components/resumePreview/ResumeEntry.jsx`, `client/src/components/resumePreview/ResumeSection.jsx`, `client/src/components/resumePreview/ResumeDocument.jsx`, `client/src/components/resumePreview/ResumePreviewPanel.jsx`, `client/tests/resumePreview.test.mjs`.
- Modified: `client/src/components/resumeBuilder/ResumeEditorToolbar.jsx`, `client/src/components/resumeBuilder/ResumeSectionNav.jsx`, `client/src/pages/ResumeBuilder.jsx`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `docs/HANDOVER.md`.

### Verification Status
- Backend automated tests (`cd server && npm test`): **102/102 passing**.
- Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **17/17 passing**, ESLint clean (`0` errors), Vite build passing.
- Isolated Chrome CDP passed across `1440px`, `1280px`, `1024px`, `768px`, and `390px` (Light & Dark, zero backend calls during preview edits/zoom, sidebar collapse/expand, multi-page estimation, `0` console errors) with 7 synthetic screenshots verified.
- Next Milestone: **Phase 2.4 — Fixed Template and Design Customization**.


---

## Phase 2.4 Handover Summary — Fixed Template and Design Customization (`feature/resume-builder`)

### Implemented Changes
- **Presets, Validation & Partial PATCH (`client/src/lib/resumeTemplateSchema.js`, `resumeBuilderValidation.js`, `resumeEditorState.js`)**:
  - Defined `FORMATTING_PRESETS` (`compact`, `balanced`, `spacious`), `detectFormattingPreset`, `applyFormattingPreset`, strict `validateTemplateSettings` preserving valid off-step saved values, `"design"` section error mapping, minimal-key `templateSettings` PATCH diffing, and per-key mid-save `reconcileSaveSuccess`.
- **Design Settings Drawer & UI Refinements (`client/src/components/resumeBuilder/DesignSettingsDrawer.jsx`, `ResumeEditorToolbar.jsx`, `ResumeSectionNav.jsx`, `ResumeHeader.jsx`, `ResumePreviewToolbar.jsx`, `ResumePreviewPanel.jsx`, `resumePreviewModel.js`, `ResumeBuilder.jsx`)**:
  - Built accessible `DesignSettingsDrawer.jsx` (pinned header/footer, keyboard `Esc` + focus restoration, non-modal `lg+` / modal `< lg`, paired range + number inputs with partial-typing buffer, `A4`/`US Letter`, margins, `Compact`/`Balanced`/`Spacious` + derived `Custom` badge, confirmed `Reset Formatting to Defaults` mentioning `A4`, and formatting-only `Undo`).
  - Added pure `computeFitScale`, `window.resize` listener alongside `ResizeObserver`, mobile `<select id="mobile-section-select">`, two-row toolbar with muted `v{revision}`, and clean `ResumeHeader` wrapping without orphan `|` tokens.

### Created & Modified Files (Phase 2.4)
- Created: `client/src/components/resumeBuilder/DesignSettingsDrawer.jsx`, `client/tests/resumeDesignSettings.test.mjs`.
- Modified: `client/src/lib/resumeTemplateSchema.js`, `client/src/lib/resumeBuilderValidation.js`, `client/src/lib/resumeEditorState.js`, `client/src/lib/resumePreviewModel.js`, `client/src/components/resumePreview/ResumePreviewPanel.jsx`, `client/src/components/resumePreview/ResumeHeader.jsx`, `client/src/components/resumePreview/ResumePreviewToolbar.jsx`, `client/src/components/resumeBuilder/ResumeSectionNav.jsx`, `client/src/components/resumeBuilder/ResumeEditorToolbar.jsx`, `client/src/pages/ResumeBuilder.jsx`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `docs/HANDOVER.md`.

### Verification Status
- Backend automated tests (`cd server && npm test`): **102/102 passing**.
- Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **22/22 passing**, ESLint clean (`0` errors), Vite `v8.4.4` build passing.
- Isolated Chrome CDP passed across `1440px`, `1280px`, `1024px`, `768px`, and `390px` (Light & Dark themes, `0` backend calls during live customization, `Esc` focus restoration, Save + reload persistence, mobile `A4`/`LETTER` Fit zero overflow, `0` console errors) with 7 synthetic screenshots verified.
- Next Milestone: **Phase 2.5 — Text-Selectable PDF Export**.


---

## Phase 2.5 Handover Summary — Text-Selectable PDF Export (`feature/resume-builder`)

### Implemented Changes
- **Dependencies & OFL Fonts (`client/package.json`, `client/src/assets/fonts/*`, `client/src/lib/resumePdfFonts.js`)**:
  - Installed `pdfkit@^0.21.0` (MIT) and bundled SIL OFL-1.1 Liberation Sans TTFs (`Regular`, `Bold`, `Italic`, `BoldItalic`) locally with `loadLiberationFonts()` lazy binary loading, separated rendering-limitation checks (`getRenderingLimitationForCodePoint`, catching RTL Hebrew/Arabic/Indic/CJK/Emoji regardless of glyph table presence) from per-style font-face glyph availability (`regular`, `bold`, `italic`, `boldItalic`), blocking visible unsupported content cleanly while ignoring hidden sections.
- **Grapheme-Safe Planner & Lazy Renderer (`client/src/lib/resumePdfLayout.js`, `client/src/lib/resumePdfExport.js`)**:
  - Shared `buildResumePreviewModel` ordering, filtering, partial dates, validated links, `A4`/`LETTER` specs, and formatting settings (`font: null` + `autoFirstPage: false` + `lineBreak: false` preventing hidden PDFKit page breaks).
  - Shared `computeEntryMinHeight` keep-with-next rule prevents orphaned section headings; renders clickable URI `/Annots` boxes cleanly without overlapping adjacent text or right-aligned dates.
- **Download Lifecycle & CI Isolation (`client/src/lib/resumePdfDownload.js`, `ResumeEditorToolbar.jsx`, `ResumeBuilder.jsx`, `.github/workflows/ci.yml`, `tests/integration/phase2_5_pdf_roundtrip.test.js`)**:
  - Export captures immutable `structuredClone` snapshots (supporting unsaved local edits with zero DB writes), guards against rapid clicks and `sessionEpoch`/resume-ID/unmount races, sanitizes `.pdf` filenames, and revokes Object URLs cleanly. Cross-stack `extractPdfData` round-trip verification runs in its own CI job (`pdf_integration`) so `backend` and `frontend` jobs stay strictly decoupled.

### Created & Modified Files (Phase 2.5)
- Created: `client/src/assets/fonts/LiberationSans-*.ttf`, `client/src/assets/fonts/LICENSE.OFL.txt`, `client/src/lib/resumePdfFonts.js`, `client/src/lib/resumePdfLayout.js`, `client/src/lib/resumePdfExport.js`, `client/src/lib/resumePdfDownload.js`, `client/tests/resumePdfExport.test.mjs`, `tests/integration/phase2_5_pdf_roundtrip.test.js`.
- Modified: `.github/workflows/ci.yml`, `client/package.json`, `client/package-lock.json`, `client/src/components/resumeBuilder/ResumeEditorToolbar.jsx`, `client/src/pages/ResumeBuilder.jsx`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `docs/HANDOVER.md`.

### Verification Status
- Clean-install `backend` CI simulation (`npm ci && npm test`): **102/102 passing** (`npm audit --omit=dev`: 0 vulnerabilities; 2 moderate dev-only `minimatch` via `nodemon`).
- Clean-install `frontend` CI simulation (`npm ci && npm test && npm run lint && npm run build`): **28/28 passing**, ESLint clean (`0` errors), Vite `v8.4.4` build clean (`npm audit` & `npm audit --omit=dev`: 0 vulnerabilities).
- Cross-stack PDF integration test (`node --test tests/integration/phase2_5_pdf_roundtrip.test.js`): **1/1 passing**.
- Chrome CDP passed on desktop (`1440px`) and mobile-emulated (`390px`) viewports; preview vs exported page counts (`1/1`, `2/2`, `3/3`, `1/1`, `1/1`) and extracted content completeness/order/deduplication/hidden-exclusion verified across all 5 synthetic PDF artifacts (`0` console errors).
- Next Milestone: **Phase 2.6 — AI-Assisted Resume Content Improvement**.

## Phase 2.6 — AI-Assisted Resume Content Improvement (Completed)

### Implemented Changes
- **Backend Endpoint & Grounding (`server/src/controllers/resumeImproveController.js`, `server/src/utils/aiGroundingUtils.js`)**:
  - Reused `POST /api/resume-improve/improve` and `aiService.js` (`groq,gemini`, bounded timeouts, cooldowns, HTTP `503` when all providers fail, zero fabricated rewrites) with full `ResumeAnalyzer.jsx` backward compatibility.
  - Enforced `ALLOWED_IMPROVE_ACTIONS` (`improve_wording`, `make_concise`, `correct_grammar`, `professional_tone`), server-authoritative `BUILDER_FIELD_LIMITS` (`3000`/`500`/`500`/`400`/`1000`/`500`), HTTP `400` rejections for unsupported fields/actions/unconsented context, unit-aware metric preservation (`15ms` vs `15%`), non-numeric claim checks, placeholder blocking, HTML/script markup filtering preserving `Array<T>`, `C++`, `C#`, `<=`, and `>=`, and sanitized error logging.
- **Frontend Targeting, Privacy Modal & Stable Bullet Identity (`client/src/lib/resumeAiImprove.js`, `client/src/lib/resumeEditorState.js`, `client/src/components/resumeBuilder/AiImproveModal.jsx`, `SummaryEditor.jsx`, `RepeatableEntrySection.jsx`, `SimpleEntryListEditor.jsx`, `CustomSectionsEditor.jsx`, `client/src/pages/ResumeBuilder.jsx`)**:
  - Added "Improve with AI" controls strictly on Summary, Experience bullets, Project bullets, Achievements, and Custom item descriptions/bullets (leaving Personal Info, Technical Skills, Education, Certifications, Languages, dates, URLs, and grades untouched).
  - Implemented `AiImproveModal.jsx` with default selected-text-only mode (`includeContext: false`), explicit opt-in metadata disclosure (`formatSharedContextPreview`), side-by-side comparison, non-truncated `exceedsMaxLength`/placeholder/claim blockers, separated `followUpQuestions`, `503` Retry recovery, stale-edit blocking, client-only `state.bulletKeys` tracking across duplicate bullets/reordering/deletion, live preview sync without auto-saving MongoDB, and single-field targeted `Undo`.

### Created & Modified Files (Phase 2.6)
- Created: `client/src/lib/resumeAiImprove.js`, `client/src/components/resumeBuilder/AiImproveModal.jsx`, `server/tests/phase2_6_resume_improve.test.js`, `client/tests/resumeAiImprove.test.mjs`.
- Modified: `server/src/utils/aiGroundingUtils.js`, `server/src/controllers/resumeImproveController.js`, `client/src/lib/resumeEditorState.js`, `client/src/components/resumeBuilder/SummaryEditor.jsx`, `client/src/components/resumeBuilder/RepeatableEntrySection.jsx`, `client/src/components/resumeBuilder/SimpleEntryListEditor.jsx`, `client/src/components/resumeBuilder/CustomSectionsEditor.jsx`, `client/src/pages/ResumeBuilder.jsx`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `docs/HANDOVER.md`.

### Verification Status
- Backend automated tests (`cd server && npm test`): **105/105 passing**.
- Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **32/32 passing**, ESLint (`0` errors), Vite `v8.4.4` build passing.
- Cross-stack PDF integration test (`node --test tests/integration/phase2_5_pdf_roundtrip.test.js`): **1/1 passing**.
- Limited synthetic live AI check (`improveResumeContent` on `experience_bullet`): `improve_wording` (`1739ms` Groq) and `make_concise` (`1031ms` Groq) succeeded (`canApplySafely: true`, `0` grounding warnings).
- Chrome CDP passed on `1440px` & `390px` (Light & Dark themes): `0` unsupported triggers, default opt-out + metadata disclosure verified, duplicate bullet isolation + preview sync + targeted Undo + Save persistence + `503` Retry verified (`0` console errors, `0` horizontal overflow).
- Next Milestone: **Phase 2.7 — Integration with Existing Scoring Engines**.

## Phase 2.7 — Integration with Existing Scoring Engines (Completed)

### Implemented Changes
- **Fingerprint, Caching & API Reuse (`client/src/lib/resumeBuilderAssessment.js`)**:
  - Dynamically invokes `generateResumePdfBytes` (`buildResumePreviewModel`) in memory without creating Object URLs or triggering browser downloads, enforces the `5 MB` upload limit, and calls `POST /api/resume/analyze?mode=deterministic`, `POST /api/resume/feedback`, `POST /api/job-match/match?mode=deterministic`, and `POST /api/job-match/feedback` using frozen engines (`ats-compatibility-v1.4.1`, `resume-quality-v1.4.0`, `job-match-v1.4.0`).
  - Uses canonical SHA-256 fingerprints over rendered PDF content and settings (ignoring `revision`, `updatedAt`, zoom, view mode, `bulletKeys`, and hidden-section edits), JD fingerprints (invalidating Job Match only), local date rollover detection, a bounded 1-entry PDF byte cache keyed by `(sessionEpoch, resumeId, draftFingerprint)`, and conservative criterion-to-section mapping (`getRecommendationTargets`) avoiding hidden sections.
- **Consent-First Assessment Drawer & Session Isolation (`client/src/components/resumeBuilder/ResumeAnalysisDrawer.jsx`, `ResumeEditorToolbar.jsx`, `ResumeBuilder.jsx`)**:
  - Added **Analyze** toolbar control and responsive **ResumeAnalysisDrawer** presenting independent **Parse Readiness**, **Resume Quality**, and JD-gated **Job Match** (`EligibilityStatusCard`, `RequirementGroupCard`, `AssessmentScoreCard`, `AssessmentBreakdown`, `CriterionEvidenceList`, `AssessmentLimitations`) plus explicit optional `AIFeedbackPanel` controls disabled when outdated.
  - Keeps assessments strictly in memory per `(sessionEpoch, resumeId)` without mutating `ResumeContext` or Dashboard summaries, aborts superseded requests on resume/session changes or unmount, retains in-flight edit results under their original analyzed fingerprint marked **Outdated**, and navigates directly to visible editor sections without altering content or formatting automatically.

### Created & Modified Files (Phase 2.7)
- Created: `client/src/lib/resumeBuilderAssessment.js`, `client/src/components/resumeBuilder/ResumeAnalysisDrawer.jsx`, `client/tests/resumeBuilderAssessment.test.mjs`, `server/tests/phase2_7_cleanup_privacy.test.js`, `tests/integration/phase2_7_builder_scoring_parity.test.js`.
- Modified: `.github/workflows/ci.yml`, `client/src/components/resumeBuilder/ResumeEditorToolbar.jsx`, `client/src/pages/ResumeBuilder.jsx`, `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `docs/HANDOVER.md`.

### Verification Status
- Backend automated tests (`cd server && npm test`): **107/107 passing**.
- Client automated tests, lint & build (`cd client && npm test && npm run lint && npm run build`): **36/36 passing**, ESLint (`0` errors), Vite `v8.4.4` build passing with preserved lazy PDFKit/font splitting.
- Cross-stack integration & parity tests (`node --test tests/integration/phase2_*.test.js`): **2/2 passing**.
- Chrome CDP passed on `1440px` & `390px` (Light & Dark themes) using real PDF generation and real backend deterministic scoring (`0` downloads, `0` unconsented AI/upload calls, `0` Dashboard `localStorage` writes, `0` console errors, `0` horizontal overflow).
- Phase 2.8 (**Existing Resume Import**) implemented on `feature/resume-builder`:
  - Deterministic PDF import preview (`POST /api/resumes/import/preview`) + atomic `Idempotency-Key` support on `POST /api/resumes` (AI `/import/assist`, OCR, DOCX deferred).
  - Review modal (`ResumeImportModal.jsx`, `resumeImportState.js`) reusing existing section editors with unmapped block resolution, partial/unmapped acknowledgements, zero AI calls inside review, uncertain-create recovery, and `sessionEpoch` isolation.
  - Verified: `111/111` backend tests, `38/38` frontend tests, `3/3` integration tests, ESLint clean, Vite build clean, Chrome CDP verified across Light/Dark desktop & mobile.
- Phase 2.9 (**Saved Resume Management, Duplication and Autosave**) implemented on `feature/resume-builder`:
  - Backend: Escaped search & allowlisted sort on `GET /api/resumes` + `POST /api/resumes/:id/duplicate` (`expectedRevision` `409`, user-scoped `Idempotency-Key` replay even post-source edit/deletion, independent copies).
  - Frontend: `ResumeDraftList` search/sort/rename/duplicate/quick PDF download, `DuplicateChoiceModal` (`Save & Duplicate` / `Duplicate Saved Version` / `Cancel`), `1500ms` debounced single-flight autosave coordinator (`resumeAutosave.js`), `analyzeUncertainServerState` read-only comparison, `409`/`404`/offline/validation handling, user-scoped Autosave On/Off toggle, and session timer cleanup.
  - Carry-forward check fixed trailing `-` cleanup on dated lines and adaptive sidebar column gutter detection in `resumeImportService.js`.
  - Live MongoDB verified partial unique index `{ user: 1, importIdempotencyKey: 1 }` and concurrent duplicate/import idempotency; Chrome CDP passed across `1440px`/`768px`/`390px` (Light/Dark, two-tab `409`, offline/uncertain recovery, logout timer cancellation).
- Phase 2.10 (**Final Testing and Acceptance**) complete on `feature/resume-builder`:
  - Isolated `mongodb_integration` CI job added to `.github/workflows/ci.yml` (`server/tests/mongodb/phase2_10_mongodb.test.js` / `npm run test:mongo`); zero-skip standalone backend suite (`118/118`), `phase2_10_security_audit.test.js`, and 8-layout independent `phase2_10_acceptance.test.js` passing under both **Node `v22.14.0`** clean `npm ci` and **Node `v26.15.0`**.
  - Importer P2 fixes applied cleanly in `resumeImportService.js` (`Staff Engineer ( )` parens strip + section-scoped consumed IDs preventing duplicate-bullet false unmapped blocks).
  - Updated `README.md` with full Phase 2 documentation and placement demo checklist; audited fonts/licenses (`LICENSE.OFL.txt`), `.gitignore`, `server/uploads` (`0` files), and `npm audit --omit=dev` (`0` prod vulns in `server` & `client`).
- Next Step: Phase 3 (**Intelligent Skill Gap Analysis**) and Phase 4 (**Career Journey & Analytics**) are **postponed** with illustrative **Coming Soon** preview pages only (`/skill-gap` -> `SkillGapPreview.jsx`, `/career-journey` -> `CareerJourneyPreview.jsx`, shared `StoryShell.jsx`). Real analysis and analytics functionality are NOT implemented.
