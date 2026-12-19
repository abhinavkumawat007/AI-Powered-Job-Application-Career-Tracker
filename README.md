# CareerAI — AI-Powered Job Application & Career Tracker

CareerAI is a full-stack MERN workspace for tracking job applications, analyzing resume PDF structure and content deterministically, matching resumes against job descriptions with transparent requirement breakdowns, rewriting resume bullets conservatively, and receiving grounded AI career guidance.

---

## Problem Statement

Job seekers and early-career developers commonly encounter three disconnected workflows:
1. Opaque "black-box ATS scores" that conflate PDF parsing structure, general resume quality, and role-specific fit into one unexplained number.
2. AI resume tools that fabricate metrics, claim proficiency in listed-only or "currently learning" skills, or ignore embedded PDF hyperlinks.
3. Scattered application spreadsheets detached from career assistant guidance.

CareerAI addresses these issues by separating **deterministic rule-based scoring** from **AI-generated qualitative feedback**, enforcing strict grounding and untrusted-input boundaries, and pairing everything with a protected application tracker.

---

## Key Implemented Features

### 1. Resume Analyzer (`/resume-analyzer`)
Evaluates an uploaded PDF resume across **two independent internal heuristics** (never averaged together):
- **Parse Readiness (Beta)** (`ats-compatibility-v1.4.1`): Measures PDF text extractability, section heading recognition, coordinate-aware reading order, contact & embedded `/Annots` link extraction, date association, and file structure/page processing.
- **Resume Quality (Beta)** (`resume-quality-v1.4.0`): Evaluates project/experience depth, 6-tier practical skill evidence, outcomes & impact evidence, bullet clarity/uniqueness, completeness, and education metadata with career-stage adaptation (`early_career`, `experienced`, `uncertain`) so students/freshers are not penalized solely for lacking full-time roles.
- **Progressive Loading**: Deterministic scores render first; AI qualitative feedback (`summary`, `strengths`, `weaknesses`, `suggestions`) loads independently with retry support without re-uploading the PDF and deterministic fallback when cloud providers are unavailable.

### 2. AI Resume Content Improvement
- Rewrites a user-selected bullet or resume section (`POST /api/resume-improve/improve`) with full resume context disabled by default (`includeFullContext: false` opt-in).
- Grounded post-processing verifies that original facts are preserved and unverified numbers/unbuilt features are flagged or sanitized cleanly.

### 3. Job Matcher (`/job-matcher`)
- **Job Match Relevance (Beta)** (`job-match-v1.4.0`): Evaluates resumes against a job description across Required Skills (`40`), Relevant Experience & Projects (`25`), Preferred Skills (`15`), Education & Qualifications (`10`), Role & Responsibilities (`5`), and Soft Skills (`5`).
- Supports `ALL`, `ANY_OF`, and `MIN_COUNT` skill requirement groups without penalizing unused alternatives, distinguishes **required skill group presence** vs **weighted practical evidence** (`requiredSkillsSummary`), and computes **Mandatory Eligibility** separately from numerical relevance (including per-entry degree checks and completion timelines).
- Includes direct **Add to Applications** modal saving cleanly without polluting notes with personal resume text.

### 4. Application Tracker & Dashboard (`/applications`, `/dashboard`)
- Protected user-scoped CRUD (`Applied`, `Screening`, `Interview`, `Offer`, `Rejected`, `Withdrawn`) with search, status filtering, date tracking (`appliedDate`, `interviewDate`, `deadline`), strict backend allowlist validation, interactive activity charts (Recharts), upcoming reminders, and independent Dashboard summary cards.

### 5. AI Career Assistant (`/ai-career`)
- Answers questions using the authenticated user's real MongoDB application records (`Applied` vs `Interview` vs `Offer` status distinction, missing-date awareness), builds calendar-aligned study roadmaps using browser/header `x-timezone` (`UTC` fallback), and renders responses safely via pure-React Markdown (`SafeMarkdown.jsx`).

### 6. Single-Column ATS Resume Builder (`/resume-builder`)
- **Fixed ATS Single-Column Schema (`resume-builder-v1`, `ats-single-column-v1`)**: Supports Personal Info, Professional Summary, Education, Technical Skills, Experience, Projects, Certifications, Achievements, Languages, and up to 5 Custom Sections with drag-free deterministic ordering, visibility toggling, custom headings, and real-time A4/US Letter preview.
- **Native Text-Selectable PDF Export**: Lazy-loaded `PDFKit` + OFL-licensed Liberation Sans font subsets ([LICENSE.OFL.txt](./client/src/assets/fonts/LICENSE.OFL.txt)) generate searchable PDFs with safe `/Annots` hyperlinks, visible unsupported-script blocking, omitted hidden sections, and zero uploads.
- **AI-Assisted Content Writing**: Inline targeted field improvements (`improve_wording`, `make_concise`, `correct_grammar`, `professional_tone`) with default-off optional context, factual grounding checks, explicit `503` provider failure handling, and single-step AI Undo.
- **Integrated In-Memory Assessments**: Generates in-memory PDFs without browser downloads or DB writes to run the frozen Parse Readiness, Resume Quality, and JD Job Match engines, tracked by SHA-256 content fingerprints (**Outdated** -> **Reanalyze**).
- **Deterministic PDF Import (`POST /api/resumes/import/preview`)**: Parses text-based PDFs up to 5 MB cleanly without AI keys, classifies mapped/ambiguous/unmapped blocks + unassociated hyperlinks for review, and enforces atomic `Idempotency-Key` creation on confirmation.
- **Saved Resume Management, Duplication & Autosave**: Server-wide escaped title search, allowlisted sorting, pagination, inline rename, deep independent duplication (`POST /api/resumes/:id/duplicate` with `expectedRevision` and `Idempotency-Key`), quick PDF download, and single-flight `1500ms` debounced autosave with user-scoped On/Off toggle, validation/offline/deleted-resume pauses, uncertain-outcome server comparison, and HTTP `409` revision-conflict recovery.

---

## Technology Stack

- **Frontend**: React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, Axios, Lucide React, Recharts, `pdfkit`.
- **Backend**: Node.js (`>= 22.12.0`; CI targets Node 22 LTS, locally verified on both `v22.14.0` and `v26.15.0`), Express 5, Mongoose 9, JWT (`jsonwebtoken`), `bcryptjs`, Multer (`5MB` PDF limit), `pdf-parse` v2 (`PDFParse` / `pdfjs-dist`).
- **AI Providers**: Cloud orchestration via `groq-sdk` (`openai/gpt-oss-120b` primary) and `@google/genai` (`gemini-3.1-flash-lite` secondary) with bounded timeouts, abort cancellation, circuit cooldown, and rule-based fallbacks where applicable.

---

## Architecture Overview

```text
React SPA (Vite + Tailwind v4)
  │  Authorization: Bearer <JWT>, x-timezone, Idempotency-Key
  ▼
Express 5 API (Strict CORS Allowlist + Auth Middleware + Multer 5MB PDF Guard)
  ├── /api/auth           -> Register, Login, Profile, Change Password (bcrypt 72-byte guarded)
  ├── /api/applications   -> User-scoped CRUD (strict schema allowlist + ObjectId validation)
  ├── /api/resumes        -> Resume Builder CRUD, Search/Sort, /:id/duplicate, /import/preview
  ├── /api/resume         -> Single-parse PDF extraction + Parse Readiness & Resume Quality + AI Feedback
  ├── /api/job-match      -> JD parser + Job Match Relevance & Mandatory Eligibility + AI Feedback
  ├── /api/resume-improve -> Selected-text rewriting with grounding checks (503 on all-provider failure)
  └── /api/ai/career      -> Application-grounded career assistant & calendar-aligned roadmaps (503 on failure)
```

### Repository Structure
```text
├── .github/workflows/ci.yml        # Isolated backend, frontend, pdf_integration & mongodb_integration jobs
├── client/
│   ├── src/
│   │   ├── assets/fonts/           # OFL-licensed Liberation Sans TTF fonts + LICENSE.OFL.txt
│   │   ├── components/             # Layout, dashboard, resume studio, assessment & import modals
│   │   ├── context/                # ThemeContext & session-isolated ResumeContext
│   │   ├── lib/                    # resumeAutosave, resumePdf*, resumeImportState, assessmentAdapters, validation
│   │   ├── pages/                  # Landing, Login, Register, Dashboard, Applications, ResumeBuilder, Analyzer, Matcher, AI
│   │   └── services/               # Axios API clients, JWT interceptor & auth session event bus
│   └── tests/                      # Standalone client unit tests (mocked/pure ESM)
├── tests/integration/              # Cross-stack PDF export, scoring parity & 8-layout import suites
└── server/
    ├── src/
    │   ├── config/                 # MongoDB connector, template config & strict CORS allowlist resolver
    │   ├── controllers/            # Auth, Applications, Resume Builder, Import, Analyzer, Matcher, Improve, AI
    │   ├── middlewares/            # JWT guard & Multer 5MB PDF filter
    │   ├── models/                 # User, Application & Resume (strict sub-schemas + partial unique indexes)
    │   ├── services/
    │   │   ├── ai/                 # aiService orchestrator, Groq/Gemini clients, deterministic fallback
    │   │   ├── ats/                # PDF geometry extraction, layout, field association & Parse Readiness
    │   │   ├── resumeImport/       # Deterministic PDF-to-schema importer & block accounting
    │   │   ├── resumeQuality/      # Content parser, experience, skill evidence, impact & clarity checks
    │   │   └── jobMatch/           # JD requirement groups, matchers, eligibility & relevance engine
    │   └── utils/                  # Canonical skills (66), resume validator, scoreTransparency, HMAC facts
    └── tests/                      # Standalone backend suites + tests/mongodb/ isolated MongoDB concurrency suite
```

---

## Deterministic Scoring & PDF Processing Highlights

1. **Zero LLM Numerical Scoring**: All scores (`0–100` normalized + invariant-validated `scoreRange`) are deterministic. Switching between Groq, Gemini, or fallback commentary never alters numerical scores.
2. **Score-Range Transparency (`scoreTransparencyUtils.js`)**: Reports exact scores only when `100%` of applicable rubric weights are assessable; otherwise emits `lower–upper` score ranges with outward rounding, confirmed earned points, unverified weights, and an internal `75%` minimum coverage gate (`score: null` when unreadable or below coverage).
3. **Single-Parse PDF Geometry & Hyperlinks**: Reuses one `PDFParse` / `pdfjs-dist` instance (`parser.load()`) to extract viewport-transformed bounding boxes, reading order, sweep-line overlap checks (up to `10` pages / `6,000` items per page), and `/Annots` destination URLs (classified separately into LinkedIn profiles, GitHub profiles, repositories, certifications, and portfolios).
4. **Canonical Skill Detection (`skillUtils.js`)**: Boundary-safe matching prevents `Java` from matching `JavaScript`, `C` from matching `C++`/`C#`/`Objective-C`, and `NodeJS` from triggering `JS`, while resisting unlinked keyword-stuffing dumps.

---

## Local Setup & Running

### Prerequisites
- Node.js `>= 22.12.0`
- MongoDB instance (local or Atlas URI)
- Groq and/or Gemini API keys (optional for deterministic tests/scoring; required for live cloud AI feedback)

### 1. Configure Environment Variables
Copy the provided example templates (never commit private `.env` files):

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

See [server/.env.example](./server/.env.example) and [client/.env.example](./client/.env.example) for required vs optional variables.

> **macOS Port Note**: macOS AirPlay Receiver listens on port `5000`. Run the backend with `PORT=5001` in `server/.env` (matching `VITE_API_URL=http://localhost:5001`).

### 2. Install Dependencies & Start Development Servers
```bash
# Terminal 1 — Backend
cd server
npm install
npm run dev

# Terminal 2 — Frontend
cd client
npm install
npm run dev
```

### 3. Automated Verification Commands
```bash
# Backend standalone regression & security suite (no DB or API keys required)
cd server && npm test

# Backend isolated MongoDB atomic concurrency, unique index & idempotency suite
cd server && MONGODB_URI="mongodb://127.0.0.1:27017/careerai_ci_test" npm run test:mongo

# Frontend unit tests, ESLint, and production bundle check
cd client && npm test && npm run lint && npm run build

# Cross-stack PDF export round-trip, 8-layout import accuracy & scoring parity suite
node --test tests/integration/phase2_*.test.js
```

---

## Security & Trust Controls

- **Authentication**: `bcryptjs` password hashing (`12` rounds) with 72-byte UTF-8 checks, `tokenVersion`-aware `7d` JWT authentication (`protect` middleware revoking prior sessions on password reset/change), Google Identity Services OIDC verification (`google-auth-library` anchored on partial-unique `googleSub` without silent email auto-linking), single-use SHA-256 verification/reset tokens (`nodemailer` SMTP, no-referrer & URL query scrubbing, credential-confirmed verification preventing pre-account hijacking), `express-rate-limit` route protection, and `verificationStatus: "unknown"` legacy compatibility ([migrateAuthUsers.js](./server/scripts/migrateAuthUsers.js)). *(Note: If configuring Resend SMTP with `onboarding@resend.dev`, Resend restricts test delivery to the verified Resend account owner address until a custom sending domain is verified.)*
- **Session Isolation**: Switching accounts, logging out, or hitting HTTP `401` aborts pending frontend requests, clears debounced autosave timers, resets `ResumeContext` (`activeResumeFile`, `lastAnalysis`), and scopes `localStorage` summaries, notifications, and boolean autosave preference per user ID without caching resume text.
- **Authorization & Input Validation**: Applications and Resume Builder enforce `{ _id, user: req.user._id }` ownership filters, strict schema field allowlists, `$`/`.` operator rejection, strict 24-hex ObjectId checks, 256 KB document size limits, and literal-escaped regex title searches.
- **Idempotency & Optimistic Concurrency**: `PATCH /api/resumes/:id` enforces `baseRevision` matching (`409 REVISION_CONFLICT`); `POST /api/resumes` and `POST /api/resumes/:id/duplicate` enforce optional user-scoped `Idempotency-Key` replay via a partial unique MongoDB index.
- **CORS**: Environment-driven `CORS_ALLOWED_ORIGINS` allowlist (`http`/`https` origins only; `Idempotency-Key` explicitly permitted; no wildcard `*` with credentials; fail-closed in `production`).
- **AI Prompt & Payload Boundaries**: Resume/JD/note blocks are wrapped in `<UNTRUSTED_*>` delimiters; client-supplied `structuredFactsToken` metadata is HMAC-SHA256 verified against `userId` and resume SHA-256 hash; uploaded PDFs are cleaned up immediately after extraction or import preview.

---

## Known Limitations & Roadmap

- **Internal Heuristics Only**: Scores (`Parse Readiness`, `Resume Quality`, `Job Match Relevance`) are CareerAI's internal deterministic heuristics — not universal commercial ATS acceptance guarantees or hiring probability predictions.
- **PDF Import & Export Boundaries**: Scanned/image-only PDFs (no OCR), DOCX files, and AI-assisted auto-mapping (`/import/assist`) are intentionally deferred; geometry checks cap at `10` pages (`geometryUnverifiedPages` reported explicitly beyond cap); PDF export supports Helvetica / bundled OFL Liberation Sans Latin, Greek, and Cyrillic glyphs and blocks visible unsupported complex scripts rather than silently corrupting text.
- **Autosave & Concurrency**: Autosave keeps unsaved drafts in React memory (not offline `localStorage` persistence across browser refresh), uses explicit `409` conflict resolution rather than CRDT auto-merging, and does not provide snapshot-isolated offset pagination under concurrent mutations.
- **Roadmap**:
  - **Phases 1–2**: Complete (Core Workspace + Single-Template ATS Resume Studio).
  - **Phases 3–4**: Intelligent Skill Gap Analysis & Career Journey analytics.
  - **Phase 5**: Production hardening and deployment.

---

## Demonstration Checklist (Interview Walkthrough)
1. **Import & Review**: Open `/resume-builder` -> **Import PDF** -> upload an independent PDF resume -> inspect mapped/unmapped blocks -> assign an unmapped block -> confirm **Create Resume** (verify 0 DB writes before confirm).
2. **Live Edit, Design & Autosave**: Edit bullets or switch A4/US Letter in **Design** -> observe instant live preview -> wait `1.5s` for debounced autosave -> verify **Saved** + `Last saved` timestamp & reload persistence.
3. **AI Writing & Integrated Scoring**: Use **Improve with AI** (`includeContext` default off) and **AI Undo** -> open **Analyze** -> run in-memory **Parse Readiness** / **Resume Quality** / **Job Match** -> make an edit and observe **Outdated** badge -> **Reanalyze**.
4. **Search, Duplicate & PDF Export**: Click **Duplicate** (test **Save & Duplicate** vs **Duplicate Saved**) -> search/sort/rename cards in Drafts -> trigger **Download PDF** -> verify native selectable text and clickable hyperlinks in exported PDF.
