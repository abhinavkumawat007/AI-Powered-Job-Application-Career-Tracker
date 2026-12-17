# AGENTS.md — Persistent Development Rules & Constraints

## Project Identity
- **Name**: CareerAI — AI-Powered Job Application & Career Tracker
- **Repository**: MERN + Vite + Tailwind CSS v4 + React Router v7 + Gemini/Groq AI platform.

## Architectural & Design Constraints
1. **Do not rewrite working backend endpoints** or unnecessarily migrate frameworks. Preserve API contracts (`/api/auth`, `/api/applications`, `/api/resume`, `/api/job-match`, `/api/resume-improve`, `/api/ai`).
2. **Deterministic vs. AI Separation**:
   - Numerical ATS Readiness Scores and Job Match Scores MUST remain deterministic (`resumeController.js`, `jobMatchController.js`, `skillUtils.js`). Never replace numerical scoring with AI-generated scores.
   - AI provides qualitative commentary, recommendations, bullet improvement, and career chat via `server/src/services/ai/aiService.js`.
3. **AI Provider Rules**:
   - Use the shared `aiService.js` orchestrator (`generateStructuredJSON`, `generateText`) for all AI calls.
   - Never introduce a hard runtime dependency on local Ollama (`11434`).
   - Always enforce bounded per-provider timeouts, overall request deadlines, and `retryOptions: { attempts: 1 }` / `maxRetries: 0` on SDK clients so fallback is prompt.
   - Never fabricate AI output in AI Career Assistant or Resume Content Improvement when all cloud providers fail (return HTTP `503`).
   - Preserve deterministic results on Resume Analyzer and Job Matcher when AI fails.
4. **Canonical Skill Matching**:
   - All skill extraction must go through `server/src/utils/skillUtils.js` so aliases (`Node.js`/`NodeJS`) are deduplicated and ambiguous tokens (`Java` vs `JavaScript`, `C` vs `C++`/`C#`) remain word-boundary safe.
5. **Single ATS Resume Template Policy**:
   - The upcoming Phase 2 ATS Resume Builder uses **exactly one** fixed single-column, black-on-white, text-selectable PDF template (`client/src/lib/resumeTemplateSchema.js`). Do not add template galleries, marketplaces, or decorative multi-column resume templates.
   - Never hardcode personal candidate data.
6. **Excluded Features**:
   - Do NOT implement AI Mock Interviews, Interview Calendar, payment/subscription systems, or multi-template builders unless explicitly instructed.
7. **Theme & Layout**:
   - Authenticated pages render inside `AppLayout` (`<Outlet />`) with `ErrorBoundary` reset on navigation.
   - Use CSS custom properties from `client/src/index.css` (`--bg`, `--surface`, `--text-primary`, `--accent`, etc.) so Light, Dark, and System modes remain legible across all components.
   - Modals must use pinned header/footer (`shrink-0`) with an internally scrollable body (`flex-1 overflow-y-auto`) and `100dvh` height bounds.
8. **Security & Data Integrity**:
   - Never expose API keys, JWT secrets, or MongoDB URIs in logs or frontend responses.
   - Never log raw resume text or personal candidate data in production logs.
   - Never reset/delete MongoDB collections or overwrite `.env` files.
   - Never commit or push without explicit user approval.
9. **Documentation Maintenance**:
   - Update `AGENTS.md`, `PROJECT_CONTEXT.md`, and `PROJECT_STATUS.md` after every completed development phase.
