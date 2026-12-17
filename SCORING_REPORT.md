# CareerAI Deterministic Scoring Report

- **Generated**: 2026-12-17
- **Branch**: `feature/careerai-v2`
- **Input Source**: Real PDF parsed with `extractPdfData` from `private/Abhinav_Kumawat_Resume_Links.pdf` (`private/` is listed in `.gitignore` and excluded from Git)
- **Scoring Mode**: 100% deterministic server engines (`evaluateATSCompatibility`, `evaluateResumeQuality`, `evaluateJobMatch`), zero AI-generated scores
- **Privacy**: Phone number, email address, location/address details, and personal links are omitted from this report.

---

## Executive Summary

| Assessment | Engine Version | Normalized Score | Score Range (Beta) | Coverage | Confirmed Earned / Applicable | Assessable Weight | Status |
|---|---|---:|---:|---:|---:|---:|---|
| **Parse Readiness (Beta)** | `ats-compatibility-v1.4.1` | **100** | **100** (exact) | 100% | 100 / 100 | 100 | `completed` |
| **Resume Quality (Beta)** | `resume-quality-v1.4.0` | **85** | **81–86** | 96% | 81.5 / 100 | 96 | `completed` (`early_career`) |
| **Job Match Relevance (Beta)** | `job-match-v1.4.0` | **53** | **53** (exact) | 100% | 45.9 / 87 | 87 (13 N/A) | `completed` (`Meets stated requirements`) |

---

## 1. Real PDF Resume — Parse Readiness (`ats-compatibility-v1.4.1`)

- **PDF Extraction (`extractPdfData`)**: Opened cleanly (`1` page, `399` words, `48` coherent lines, `PDF v1.3`, `linkExtractionStatus: "extracted"`, `plainTextLinkCount: 2`, `annotationOnlyLinkCount: 4`, `totalUniqueLinks: 6`, `geometry.coverage: 100%`, `extractWallMs: 48ms`, `evalMs: 11ms`).
- **Score Range**: `100` (exact; Confirmed: `100 / 100`; Unverified weight: `0`)
- **Coverage**: `100%` (`100` assessable / `100` applicable; threshold `75%`)
- **Recovered Link Summary (counts only)**: `linkedInProfileStatus: "present"`, `gitHubProfileStatus: "present"`, `projectRepositoryCount: 2`, `certificationLinkCount: 1`, `emailLinkCount: 1`
- **Detected Canonical Technical Skills (`23`)**: `C++`, `Python`, `JavaScript`, `HTML`, `CSS`, `React.js`, `Tailwind CSS`, `Node.js`, `Express.js`, `FastAPI`, `MySQL`, `MongoDB`, `Scikit-learn`, `Machine Learning`, `Data Science`, `NLP`, `Pytest`, `Data Structures & Algorithms`, `OOP`, `REST APIs`, `JWT`, `Git`, `GitHub`

### Category Breakdown

| Category | Earned / Applicable | Max Weight | Normalized |
|---|---:|---:|---:|
| Text Extraction Quality | 25 / 25 | 25 | 100 |
| Section Heading Recognition | 20 / 20 | 20 | 100 |
| Reading Order and Layout | 20 / 20 | 20 | 100 |
| Contact Information Extraction | 15 / 15 | 15 | 100 |
| Date and Field Recognition | 10 / 10 | 10 | 100 |
| File Structure and Compatibility | 10 / 10 | 10 | 100 |

### Criterion-Level Details

| Criterion ID | Category | Points Earned / Max | Status | Evidence |
|---|---|---:|---|---|
| `ext_pdf_readable` | `text_extraction` | 8 / 8 | Passed | PDF opened cleanly (1 page(s)). |
| `ext_meaningful_text` | `text_extraction` | 7 / 7 | Passed | Extracted 399 words across 1 page(s). |
| `ext_encoding_integrity` | `text_extraction` | 5 / 5 | Passed | 0 Unicode replacement or control artifacts detected. |
| `ext_word_continuity` | `text_extraction` | 5 / 5 | Passed | Words extracted contiguously without kerning-split tokens. |
| `sec_core_headings` | `section_headings` | 12 / 12 | Passed | Recognized 6 standard section heading(s): summary, education, skills, projects, certifications, languages. |
| `sec_heading_isolation` | `section_headings` | 8 / 8 | Passed | All recognized headings appear on isolated standalone lines. |
| `lay_column_interleaving` | `reading_order_layout` | 7 / 7 | Passed | Single-stream extraction without multi-column interleaving. |
| `lay_extraction_sequence` | `reading_order_layout` | 5 / 5 | Passed | 48 coherent lines extracted across 1 page(s). |
| `lay_overlapping_text` | `reading_order_layout` | 4 / 4 | Passed | Checked 64 text item(s) across 1/1 page(s); 0 colliding non-superscript box pairs found. |
| `lay_visual_alignment` | `reading_order_layout` | 4 / 4 | Passed | Verified 64 positioned text item(s) across 1/1 page(s); 0 out-of-page boundary overflows or ordering inversions. |
| `cnt_email` | `contact_extraction` | 7 / 7 | Passed | Verified 1 valid email address(es) (redacted for privacy). |
| `cnt_phone` | `contact_extraction` | 6 / 6 | Passed | Verified 1 phone number(s) (international; redacted for privacy). |
| `cnt_profile_links` | `contact_extraction` | 2 / 2 | Passed | Detected 5 syntactically valid profile/repository/certification link(s). 2 plain-text + 4 annotation-only URL(s). |
| `dt_valid_formats` | `date_recognition` | 6 / 6 | Passed | Parsed 10 date/range expression(s) (1 expected future, 0 current/present). |
| `dt_field_association` | `date_recognition` | 4 / 4 | Passed | Dates associated with 3/3 present dated section(s) (6/7 entries, 4 right-aligned). |
| `fs_metadata_permissions` | `file_structure` | 4 / 4 | Passed | PDF v1.3 metadata parsed cleanly. |
| `fs_interactive_layers` | `file_structure` | 3 / 3 | Passed | No AcroForm or XFA interactive form layers detected. |
| `fs_page_processing` | `file_structure` | 3 / 3 | Passed | Processed 1/1 page(s) cleanly. |

> **Parse Readiness Exact Thresholds & Rules (`ats-compatibility-v1.4.1`)**:
> - Coverage gate: `75%` unrounded `rawCoverage` (`assessableWeight / applicableWeight * 100`) combined with mandatory `criticalExtractionPassed` (`isReadable && hasMeaningfulText`).
> - PDF.js geometry caps: `MAX_LAYOUT_SCAN_PAGES = 10` (if `totalPages > 10`, geometry checks mark `Unverified` and never grant full partial-doc credit), `MAX_TEXT_ITEMS_PER_PAGE = 6000`, `MAX_TOTAL_TEXT_ITEMS = 30000`, `MAX_OVERLAP_COMPARISONS = 80000`.
> - Partial-credit ratios: mixed text+image pages (`ext_meaningful_text`: proportional text-page ratio capped `1.5–5.5/7`), minor encoding artifacts (`2.5/5` when `<2%` broken chars and `<=3` replacements), minor kerning splits (`2.5/5`), partial section coverage (`6/12`), `1–2` inline/tab headings (`4/8`), minor line/column sequence disruption (`3.5/7`, `2.5/5`), minor coordinate overlaps (`2/4`), minor boundary overflow (`2/4`), AcroForm/XFA with readable static text (`1.5/3`), and partial page extraction (`3 * pagesProcessed/totalPages`). Non-password unreadable containers keep `fs_metadata_permissions` and `fs_page_processing` `Unverified` rather than triple-failing alongside `ext_pdf_readable`.

---

## 2. Real PDF Resume — Resume Quality (`resume-quality-v1.4.0`)

- **Score Range**: `81–86` (Assessed performance: `85` / `84.9%` raw; Confirmed: `81.5 / 100`; Unverified weight: `4`)
- **Coverage**: `96%` (`96` assessable / `100` applicable)
- **Career Stage**: `early_career` (`confidence: medium`) — *"Detected academic and project-focused early-career profile."*

### Category Breakdown

| Category | Earned / Applicable | Max Weight | Normalized |
|---|---:|---:|---:|
| Experience and Project Descriptions | 23.5 / 25 | 25 | 94 |
| Practical Skill Evidence | 17 / 20 | 20 | 85 |
| Achievements and Impact | 10 / 20 | 20 | 50 |
| Clarity and Professional Writing | 11 / 11 *(4 unverified)* | 15 | 100 |
| Completeness and Organization | 10 / 10 | 10 | 100 |
| Education and Qualifications | 10 / 10 | 10 | 100 |

### Criterion-Level Details

| Criterion ID | Category | Points Earned / Max | Status | Evidence |
|---|---|---:|---|---|
| `exp_purpose_scope` | `experience_projects` | 6 / 6 | Passed | Scored 2 project/role entry/entries independently (avg 6/6); 2 sentence(s) connect action, method, and reason/outcome. |
| `exp_responsibilities` | `experience_projects` | 6 / 7 | Passed | Averaged across 2 entry/entries (6/7): Built a full-stack career management platform with resume ATS analysis, job-description matching, sk |
| `exp_methods_tools` | `experience_projects` | 5.5 / 6 | Passed | Averaged across 2 entry/entries (5.5/6; 4 tag/keyword-list line(s) given minimal weight). |
| `exp_technical_depth` | `experience_projects` | 6 / 6 | Passed | Averaged across 2 entry/entries (6/6); dimensions: architecture, securityReliability. |
| `skl_dedicated_inventory` | `practical_skills` | 5 / 5 | Passed | Structured skills inventory detected (26 listed item(s), 16 in canonical 66-skill dictionary). |
| `skl_practical_context` | `practical_skills` | 7 / 10 | Partially passed | 4 detailed implementation, 0 clear contribution, 8 project-associated, 9 list-only, 0 mention-only, 2 unrelated/intent-only across 23 detected canonical skill(s) (17% active contribution coverage). |
| `skl_section_alignment` | `practical_skills` | 5 / 5 | Passed | 12/23 detected canonical skill(s) appear in experience, project, or research sections (FastAPI, Pytest, REST APIs, JWT, Python). |
| `ach_concrete_outcomes` | `achievements_impact` | 5 / 10 | Partially passed | Scored 2 entry/entries separately (avg 5/10); identified 2 candidate-reported real-sentence outcome statement(s). |
| `ach_impact_evidence_depth` | `achievements_impact` | 5 / 10 | Partially passed | Averaged across 2 entry/entries (5/10): 2 metric-backed, 2 qualitative engineering/academic outcome(s) in real sentences (claims candidate-reported). |
| `wrt_substance_clarity` | `writing_clarity` | 6 / 6 | Passed | 20 descriptive line(s) checked for generic buzzword filler vs. concrete technical substance (concise bullet fragments accepted). |
| `wrt_uniqueness_conciseness` | `writing_clarity` | 5 / 5 | Passed | 0 duplicated bullet(s) (0%) and 0 manipulative keyword-stuffing line(s). |
| `wrt_grammar_nuance` | `writing_clarity` | 0 / 4 | Unverified | Deterministic checks do not evaluate full grammar, tone, or semantic writing fluency. |
| `org_populated_sections` | `completeness_organization` | 5 / 5 | Passed | 6 substantively populated section(s), 0 empty heading stub(s). |
| `org_logical_grouping` | `completeness_organization` | 5 / 5 | Passed | 100% of non-header body content is cleanly grouped inside recognized resume sections. |
| `edu_academic_clarity` | `education_qualifications` | 7 / 7 | Passed | Credential=true, Institution/Provider=true, Timeline=true (institution prestige ignored). |
| `edu_certifications_training` | `education_qualifications` | 3 / 3 | Passed | 4 certification/training entry/entries found (issuer/date metadata=true). |

---

## 3. Real PDF Resume vs. Job Description — Job Match (`job-match-v1.4.0`)

- **Score**: **53** (exact; raw `45.9 / 87` applicable & assessable; `100%` coverage)
- **Required Skills Summary (Raw Presence vs Weighted Evidence)**: `7/7` required skill groups with detected evidence (`1` fully satisfied, `6` partially satisfied, `5` backed by practical project/work context, `2` declared-only in Skills, `0` missing, `0` unverified; weighted technical score: `71%`).
- **Mandatory Eligibility**: **`Meets stated requirements`** (`elig_education`: `met`, label `Required bachelor qualification (expected)` — *"Target degree level (bachelor) is expected/in progress rather than completed."*)
- **Experience Summary**: `totalProfessionalMonths: 0`, `relevantProfessionalMonths: 0`, `projectMonths: 2`, `relevantEntryCount: 2`, `unrelatedEntryCount: 0`

### Category Breakdown & Criteria

| Criterion / Category | Earned / Applicable | Max Weight | Normalized | Status | Evidence |
|---|---:|---:|---:|---:|---|
| `req_technical_skills` (Required Technical Skills) | 28.57 / 40 | 40 | 71 | Partially supported | 1 matched, 6 partial, 0 missing out of 7 required skill targets |
| `exp_relevance_alignment` (Relevant Experience & Projects) | 9 / 15 | 15 | 60 | Partially supported | 5/13 JD skill group/activity targets matched (3 bullet-backed full credit, 4 Tech Stack partial credit; 2 relevant, 0 unrelated entry/entries). |
| `exp_duration_sufficiency` (Requested Experience Duration) | 0 / 0 | 10 | N/A | Not applicable | No minimum duration requirement stated. |
| `pref_skills_alignment` (Preferred Skills) | 0 / 15 | 15 | 0 | Missing from resume evidence | `TypeScript`, `AWS`, `Docker` missing |
| `edu_degree_pathway` (Degree / Alternative Qualification) | 5 / 7 | 7 | 71 | Partially supported | Target degree level (bachelor) is expected/in progress rather than completed. |
| `edu_cert_requirements` (Requested Certifications) | 0 / 0 | 3 | N/A | Not applicable | Not applicable (no certifications requested). |
| `resp_activity_alignment` (Role & Responsibilities) | 3.33 / 5 | 5 | 67 | Partially supported | 2/3 JD engineering activities supported (`Full-stack, web & backend API development`, `Automated testing & quality verification`; missing `Debugging, maintenance & performance optimization`). |
| `soft_skill_evidence` (Soft Skills) | 0 / 5 | 5 | 0 | Missing from resume evidence | 0 contextual, 0 self-declared of 2 requested soft skill(s). |

### Requirement-Level Evidence

| Requirement ID | Priority | Points Earned / Max | Ratio | Status | Evidence Tier & Snippet |
|---|---|---:|---:|---|---|
| `required_javascript` | required | 4 / 5.71 | 0.70 | Partially supported | `project_associated` — `Tech Stack: Python, Scikit-learn, FastAPI, JavaScript, Pytest` |
| `required_react` | required | 4 / 5.71 | 0.70 | Partially supported | `project_associated` — `Tech Stack: React, Vite, Tailwind CSS, Node.js, Express.js, MongoDB, JWT, Gemini API, Groq API, PDF Parsing` |
| `required_nodejs` | required | 4 / 5.71 | 0.70 | Partially supported | `project_associated` — `Tech Stack: React, Vite, Tailwind CSS, Node.js, Express.js, MongoDB, JWT, Gemini API, Groq API, PDF Parsing` |
| `required_mongodb` | required | 4 / 5.71 | 0.70 | Partially supported | `project_associated` — `Tech Stack: React, Vite, Tailwind CSS, Node.js, Express.js, MongoDB, JWT, Gemini API, Groq API, PDF Parsing` |
| `required_dataStructures` | required | 3.43 / 5.71 | 0.60 | Partially supported | `explicit_declaration` — `Concepts: Data Structures & Algorithms, Object-Oriented Programming, Machine Learning` |
| `required_oop` | required | 3.43 / 5.71 | 0.60 | Partially supported | `explicit_declaration` — `Concepts: Data Structures & Algorithms, Object-Oriented Programming, Machine Learning` |
| `required_restApis` | required | 5.71 / 5.71 | 1.00 | Matched | `detailed_implementation` — `Developed a FastAPI REST API with explainability, prediction history, and validation, plus an interactive web` |
| `preferred_typescript` | preferred | 0 / 5 | 0.00 | Missing from resume evidence | `missing` — `Not found in resume evidence` |
| `preferred_aws` | preferred | 0 / 5 | 0.00 | Missing from resume evidence | `missing` — `Not found in resume evidence` |
| `preferred_docker` | preferred | 0 / 5 | 0.00 | Missing from resume evidence | `missing` — `Not found in resume evidence` |

---

## 4. Resume Quality Stress Test (Temporary Synthetic Resumes)

All four temporary resumes used identical synthetic header, education (`B.Tech in Computer Science and Engineering (Expected 2027)`), and skills (`JavaScript, TypeScript, Python, React, Node.js, Express.js, PostgreSQL, Redis, Docker, Git`), differing **only** in the project bullets under `TaskFlow — Web Application`.

| Variant | Bullets Tested | Score (Range) | Confirmed / Assessable | Exp & Projects (/25) | Achievements & Impact (/20) | Practical Skills (/20) | Writing (/11) |
|---|---|---:|---:|---:|---:|---:|---:|
| **(a) One vague line** | `- Built a web app for managing tasks and users.` | **40** (`38–43`) | 37 / 93 | 6 | 0 | 5 | 11 |
| **(b) Four short generic bullets** | `- Developed the frontend interface for users.`<br>`- Created backend APIs for storing task data.`<br>`- Worked on database queries and authentication.`<br>`- Tested the application and fixed bugs.` | **45** (`43–48`) | 42 / 93 | 11 | 0 | 5 | 11 |
| **(c) Keyword soup** | `- Tech stack: React, Node.js, Express.js, PostgreSQL, Redis, Docker, REST APIs, JWT, Git, TypeScript.`<br>`- JavaScript React Node.js Express PostgreSQL Redis Docker CI/CD Jest microservices.`<br>`- Auth, CRUD, UI, API, SQL, NoSQL, Agile, Scrum.` | **32** (`30–36`) | 30 / 93 | 1 | 0 | 5 | 9 |
| **(d) Detailed bullets (method + reason/outcome)** | `- Designed role-based access control using JWT and middleware guards in Express.js so that unauthorized workspace edits are rejected at the API boundary before hitting PostgreSQL.`<br>`- Implemented cursor-based pagination and composite indexing in PostgreSQL instead of offset queries, eliminating timeout errors on multi-thousand-row task tables.`<br>`- Built optimistic UI updates with React state reconciliation and Redis pub/sub event sync, preventing stale board cards during concurrent edits without polling.`<br>`- Added automated integration tests using Node test runner covering auth flows and schema validation, catching regression bugs before deployment.` | **95** (`90–95`) | 88 / 93 | 25 | 20 | 17 | 11 |

> Ranking observed: **(d) 95 > (b) 45 > (a) 40 > (c) 32**, and on Practical Skill Evidence: **(d) 17/20 > (b) 5/20 = (a) 5/20 = (c) 5/20** (`BUG-39` eliminated keyword-stuffing inflation). Completeness (`8/10`) and Education (`7/7`, certifications optional = `N/A`) were identical across all four variants.

---

## 5. Determinism Check

Running `evaluateATSCompatibility`, `evaluateResumeQuality`, and `evaluateJobMatch` twice sequentially on `private/Abhinav_Kumawat_Resume_Links.pdf` with the exact same timestamp produced byte-for-byte identical JSON outputs:

- `parseReadinessIdentical`: **`true`**
- `resumeQualityIdentical`: **`true`**
- `jobMatchIdentical`: **`true`**

---

## 6. Actual Command Output

### A. Real PDF Scoring, Stress Test & Determinism Run (`node ...`)

```text
sourceMode=extractPdfData(private/Abhinav_Kumawat_Resume_Links.pdf)
=== PARSE READINESS (ats-compatibility-v1.4.1) ===
score=100 range=100 coverage=100% earned=100/100 assessable=100
  ext_pdf_readable: 8/8 [Passed] | PDF opened cleanly (1 page(s)).
  ext_meaningful_text: 7/7 [Passed] | Extracted 399 words across 1 page(s).
  ext_encoding_integrity: 5/5 [Passed] | 0 Unicode replacement or control artifacts detected.
  ext_word_continuity: 5/5 [Passed] | Words extracted contiguously without kerning-split tokens.
  sec_core_headings: 12/12 [Passed] | Recognized 6 standard section heading(s): summary, education, skills, projects, certifications, languages.
  sec_heading_isolation: 8/8 [Passed] | All recognized headings appear on isolated standalone lines.
  lay_column_interleaving: 7/7 [Passed] | Single-stream extraction without multi-column interleaving.
  lay_extraction_sequence: 5/5 [Passed] | 48 coherent lines extracted across 1 page(s).
  lay_overlapping_text: 4/4 [Passed] | Checked 64 text item(s) across 1/1 page(s); 0 colliding non-superscript box pairs found.
  lay_visual_alignment: 4/4 [Passed] | Verified 64 positioned text item(s) across 1/1 page(s); 0 out-of-page boundary overflows or ordering inversions.
  cnt_email: 7/7 [Passed] | Verified 1 valid email address(es) (redacted for privacy).
  cnt_phone: 6/6 [Passed] | Verified 1 phone number(s) (international; redacted for privacy).
  cnt_profile_links: 2/2 [Passed] | Detected 5 syntactically valid profile/repository/certification link(s). 2 plain-text + 4 annotation-only URL(s).
  dt_valid_formats: 6/6 [Passed] | Parsed 10 date/range expression(s) (1 expected future, 0 current/present).
  dt_field_association: 4/4 [Passed] | Dates associated with 3/3 present dated section(s) (6/7 entries, 4 right-aligned).
  fs_metadata_permissions: 4/4 [Passed] | PDF v1.3 metadata parsed cleanly.
  fs_interactive_layers: 3/3 [Passed] | No AcroForm or XFA interactive form layers detected.
  fs_page_processing: 3/3 [Passed] | Processed 1/1 page(s) cleanly.

=== RESUME QUALITY (resume-quality-v1.4.0) ===
score=85 range=81–86 coverage=96% earned=81.5/100 assessable=96 stage=early_career
  exp_purpose_scope: 6/6 [Passed] | Scored 2 project/role entry/entries independently (avg 6/6); 2 sentence(s) connect action, method, and reason/outcome.
  exp_responsibilities: 6/7 [Passed] | Averaged across 2 entry/entries (6/7): Built a full-stack career management platform with resume ATS analysis, job-description matching, sk
  exp_methods_tools: 5.5/6 [Passed] | Averaged across 2 entry/entries (5.5/6; 4 tag/keyword-list line(s) given minimal weight).
  exp_technical_depth: 6/6 [Passed] | Averaged across 2 entry/entries (6/6); dimensions: architecture, securityReliability.
  skl_dedicated_inventory: 5/5 [Passed] | Structured skills inventory detected (26 listed item(s), 16 in canonical 66-skill dictionary).
  skl_practical_context: 7/10 [Partially passed] | 4 detailed implementation, 0 clear contribution, 8 project-associated, 9 list-only, 0 mention-only, 2 unrelated/intent-only across 23 detected canonical skill(s) (17% active contribution coverage).
  skl_section_alignment: 5/5 [Passed] | 12/23 detected canonical skill(s) appear in experience, project, or research sections (FastAPI, Pytest, REST APIs, JWT, Python).
  ach_concrete_outcomes: 5/10 [Partially passed] | Scored 2 entry/entries separately (avg 5/10); identified 2 candidate-reported real-sentence outcome statement(s).
  ach_impact_evidence_depth: 5/10 [Partially passed] | Averaged across 2 entry/entries (5/10): 2 metric-backed, 2 qualitative engineering/academic outcome(s) in real sentences (claims candidate-reported).
  wrt_substance_clarity: 6/6 [Passed] | 20 descriptive line(s) checked for generic buzzword filler vs. concrete technical substance (concise bullet fragments accepted).
  wrt_uniqueness_conciseness: 5/5 [Passed] | 0 duplicated bullet(s) (0%) and 0 manipulative keyword-stuffing line(s).
  wrt_grammar_nuance: 0/4 [Unverified] | Deterministic checks do not evaluate full grammar, tone, or semantic writing fluency.
  org_populated_sections: 5/5 [Passed] | 6 substantively populated section(s), 0 empty heading stub(s).
  org_logical_grouping: 5/5 [Passed] | 100% of non-header body content is cleanly grouped inside recognized resume sections.
  edu_academic_clarity: 7/7 [Passed] | Credential=true, Institution/Provider=true, Timeline=true (institution prestige ignored).
  edu_certifications_training: 3/3 [Passed] | 4 certification/training entry/entries found (issuer/date metadata=true).

=== JOB MATCH (job-match-v1.4.0) ===
score=53 range=53 coverage=100% earned=45.9/87 assessable=87 eligibility=Meets stated requirements
  requiredSkillsSummary: {"totalRequiredGroups":7,"groupsWithDetectedEvidence":7,"fullySatisfiedGroups":1,"partiallySatisfiedGroups":6,"practicalEvidenceGroups":5,"declarationOnlyGroups":2,"missingGroups":0,"unverifiedGroups":0,"weightedScorePercent":71}
  eligChecks: [{"id":"elig_education","label":"Required bachelor qualification (expected)","status":"met","detail":"Target degree level (bachelor) is expected/in progress rather than completed."}]
  CAT required_technical_skills: 28.57/40 (applicable=40, assessable=40, norm=71)
  CAT relevant_experience_projects: 9/25 (applicable=15, assessable=15, norm=60)
  CAT preferred_skills: 0/15 (applicable=15, assessable=15, norm=0)
  CAT education_qualifications: 5/10 (applicable=7, assessable=7, norm=71)
  CAT role_responsibilities: 3.33/5 (applicable=5, assessable=5, norm=67)
  CAT soft_skills: 0/5 (applicable=5, assessable=5, norm=0)
  REQ required_javascript (required): 4/5.71 [Partially supported] tier=project_associated | Tech Stack: Python, Scikit-learn, FastAPI, JavaScript, Pytest
  REQ required_react (required): 4/5.71 [Partially supported] tier=project_associated | Tech Stack: React, Vite, Tailwind CSS, Node.js, Express.js, MongoDB, JWT, Gemini API, Groq API, PDF Parsing
  REQ required_nodejs (required): 4/5.71 [Partially supported] tier=project_associated | Tech Stack: React, Vite, Tailwind CSS, Node.js, Express.js, MongoDB, JWT, Gemini API, Groq API, PDF Parsing
  REQ required_mongodb (required): 4/5.71 [Partially supported] tier=project_associated | Tech Stack: React, Vite, Tailwind CSS, Node.js, Express.js, MongoDB, JWT, Gemini API, Groq API, PDF Parsing
  REQ required_dataStructures (required): 3.43/5.71 [Partially supported] tier=explicit_declaration | Concepts: Data Structures & Algorithms, Object-Oriented Programming, Machine Learning
  REQ required_oop (required): 3.43/5.71 [Partially supported] tier=explicit_declaration | Concepts: Data Structures & Algorithms, Object-Oriented Programming, Machine Learning
  REQ required_restApis (required): 5.71/5.71 [Matched] tier=detailed_implementation | Developed a FastAPI REST API with explainability, prediction history, and validation, plus an interactive web
  REQ preferred_typescript (preferred): 0/5 [Missing from resume evidence] tier=missing | Not found in resume evidence
  REQ preferred_aws (preferred): 0/5 [Missing from resume evidence] tier=missing | Not found in resume evidence
  REQ preferred_docker (preferred): 0/5 [Missing from resume evidence] tier=missing | Not found in resume evidence

=== STRESS TEST (RESUME QUALITY) ===
  (a) One vague line: score=40 range=38–43 earned=37/93 | exp=6/25 ach=0/20 skl=5/20
  (b) Four short generic bullets: score=45 range=43–48 earned=42/93 | exp=11/25 ach=0/20 skl=5/20
  (c) Keyword soup: score=32 range=30–36 earned=30/93 | exp=1/25 ach=0/20 skl=5/20
  (d) Detailed bullets with method and reason or outcome: score=95 range=90–95 earned=88/93 | exp=25/25 ach=20/20 skl=17/20

=== DETERMINISM ===
{"parseReadinessIdentical":true,"resumeQualityIdentical":true,"jobMatchIdentical":true}
```

### B. Automated Test Suites

**`cd server && npm test`**:
```text
ℹ tests 97
ℹ suites 0
ℹ pass 97
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

**`cd client && npm test`**:
```text
ℹ tests 9
ℹ suites 0
ℹ pass 9
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

---

## 7. Anything That Failed or Looks Wrong

No server or client test failed (`97/97` server, `9/9` client). Remaining documented scope notes:

1. **Keyword soup (`(c)`) resolved**: `BUG-39` eliminated the `mention_only` inflation on unlinked keyword dumps, dropping `(c)` from `39` (`11/20` practical skills) to `32` (`5/20` practical skills).
2. **Resume Quality `skl_practical_context` `2 unrelated/intent-only` skills**: Expected when 2 canonical skills appear only in summary/header lines without appearing in `SKILLS` or practical bullets.
3. **Deterministic Grammar & Nuance (`4/4` unverified)**: Semantic writing fluency remains conservatively `Unverified` in `resume-quality-v1.4.0` without LLM grading.

---

## 8. What Could Not Be Tested

1. **Destination URL Reachability (HTTP checks)**:
   - Parse Readiness intentionally validates URL syntax only across extracted plain-text and annotation URLs without making outbound HTTP requests to candidate links.
2. **Live AI Commentary & End-to-End Multipart Upload**:
   - Deliberately excluded per prompt instructions (`with no AI-generated scores`).
3. **Pixel-Level Rasterized Rendering Overlap (`OCR` / Rendered Bitmap)**:
   - `lay_overlapping_text` and `lay_visual_alignment` now inspect PDF.js coordinate boxes conservatively with bounded sweep-line comparisons (`<= 10` pages, `<= 6,000` items/page), which catches coordinate-level collisions and off-page overflows without rendering bitmaps or claiming OCR support.
