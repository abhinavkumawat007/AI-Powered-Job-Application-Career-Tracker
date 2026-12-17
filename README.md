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

---

## Technology Stack

- **Frontend**: React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, Axios, Lucide React, Recharts.
- **Backend**: Node.js (tested on v26.15.0; CI targets Node 22 LTS), Express 5, Mongoose 9, JWT (`jsonwebtoken`), `bcryptjs`, Multer (`5MB` PDF limit), `pdf-parse` v2 (`PDFParse` / `pdfjs-dist`).
- **AI Providers**: Cloud orchestration via `groq-sdk` (`openai/gpt-oss-120b` primary) and `@google/genai` (`gemini-3.1-flash-lite` secondary) with bounded timeouts, abort cancellation, circuit cooldown, and rule-based fallbacks where applicable.

---

## Architecture Overview

```text
React SPA (Vite + Tailwind v4)
  │  Authorization: Bearer <JWT>, x-timezone
  ▼
Express 5 API (Strict CORS Allowlist + Auth Middleware + Multer 5MB PDF Guard)
  ├── /api/auth          -> Register, Login, Profile, Change Password (bcrypt 72-byte guarded)
  ├── /api/applications  -> User-scoped CRUD (strict schema allowlist + ObjectId validation)
  ├── /api/resume        -> Single-parse PDF extraction + Parse Readiness & Resume Quality + AI Feedback
  ├── /api/job-match     -> JD parser + Job Match Relevance & Mandatory Eligibility + AI Feedback
  ├── /api/resume-improve-> Selected-text rewriting with grounding checks (503 on all-provider failure)
  └── /api/ai/career     -> Application-grounded career assistant & calendar-aligned roadmaps (503 on failure)
```

### Repository Structure
```text
├── .github/workflows/ci.yml        # GitHub Actions CI (backend & frontend test/lint/build)
├── client/
│   ├── src/
│   │   ├── components/             # Layout, dashboard, resume & accessible assessment primitives
│   │   ├── context/                # ThemeContext & session-isolated ResumeContext
│   │   ├── lib/                    # assessmentAdapters, applicationPayload sanitizer, safeRender
│   │   ├── pages/                  # Landing, Login, Register, Dashboard, Applications, Analyzer, Matcher, AI
│   │   └── services/api.js         # Axios instance, JWT interceptor & auth session event bus
│   └── tests/                      # Client adapter & payload sanitizer unit tests
└── server/
    ├── src/
    │   ├── config/                 # MongoDB connector & strict CORS allowlist resolver
    │   ├── controllers/            # Auth, Applications, Resume, Job Match, Resume Improve, Career AI
    │   ├── middlewares/            # JWT guard & Multer PDF filter
    │   ├── models/                 # User & Application Mongoose schemas
    │   ├── services/
    │   │   ├── ai/                 # aiService orchestrator, Groq/Gemini clients, deterministic fallback
    │   │   ├── ats/                # PDF geometry extraction, layout, field association & Parse Readiness
    │   │   ├── resumeQuality/      # Content parser, experience, skill evidence, impact & clarity checks
    │   │   └── jobMatch/           # JD requirement groups, matchers, eligibility & relevance engine
    │   └── utils/                  # Canonical skill dictionary (66 skills), scoreTransparency, HMAC facts
    └── tests/                      # Automated node --test regression suites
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
# Backend deterministic & security regression suite (no DB or API keys required)
cd server && npm test

# Frontend unit tests, ESLint, and production bundle check
cd client && npm test && npm run lint && npm run build
```

---

## Security & Trust Controls

- **Authentication**: `bcryptjs` password hashing (`12` rounds) with explicit 72-byte ceiling checks to prevent silent truncation; `7d` JWT authentication (`protect` middleware); sanitized error logging.
- **Session Isolation**: Switching accounts, logging out, or hitting HTTP `401` aborts pending frontend requests, resets `ResumeContext` (`activeResumeFile`, `lastAnalysis`), and scopes `localStorage` summaries/notifications per user ID.
- **Authorization & Input Validation**: Application CRUD enforces `{ _id, user: req.user._id }` ownership filters, strict schema field allowlists, `$`/`.` operator rejection, strict 24-hex ObjectId checks, and strict calendar date validation.
- **CORS**: Environment-driven `CORS_ALLOWED_ORIGINS` allowlist (`http`/`https` origins only; no wildcard `*` with credentials; fail-closed in `production`).
- **AI Prompt & Payload Boundaries**: Resume/JD/note blocks are wrapped in `<UNTRUSTED_*>` delimiters; client-supplied `structuredFactsToken` metadata is HMAC-SHA256 verified against `userId` and resume SHA-256 hash; uploaded PDFs are cleaned up immediately after extraction.

---

## Known Limitations & Roadmap

- **Internal Heuristics Only**: Scores (`Parse Readiness`, `Resume Quality`, `Job Match Relevance`) are CareerAI's internal deterministic heuristics — not universal commercial ATS acceptance guarantees or hiring probability predictions.
- **Scope Boundaries**: OCR for scanned images and live HTTP reachability checks on resume URLs are intentionally not implemented. Deterministic grammar fluency (`wrt_grammar_nuance`) remains `Unverified` without LLM scoring.
- **Browser Verification Scope**: Automated headless Chrome CDP checks verified responsive layouts (`1440px`, `1024px`, `768px`, `390px`), Register/Dashboard, theme toggling, Applications modal creation, Resume Analyzer PDF upload, Job Matcher, and same-tab User A -> User B session isolation (`0` console errors); manual spot-checking of AI Career Assistant and Settings UI flows is recommended before production deployment.
- **Planned Phases**:
  - **Phase 2**: Single-template ATS Resume Builder (`client/src/lib/resumeTemplateSchema.js`).
  - **Phase 3–4**: Skill Gap Analysis & Career Journey analytics.
  - **Phase 5**: Production hardening, remaining dev/dependency patching, and deployment.
