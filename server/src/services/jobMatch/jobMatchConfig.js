const ENGINE_VERSION = "job-match-v1.1.0";
const MIN_MATCH_COVERAGE = 75; // Unrounded percentage; internal engineering safeguard

const REQ_STATUS = {
  MATCHED: "Matched",
  PARTIALLY_SUPPORTED: "Partially supported",
  MISSING: "Missing from resume evidence",
  UNVERIFIED: "Unverified",
  NOT_APPLICABLE: "Not applicable",
};

const ELIGIBILITY_STATUS = {
  MEETS: "Meets stated requirements",
  DOES_NOT_MEET: "Does not meet stated requirements",
  INSUFFICIENT_EVIDENCE: "Insufficient evidence",
  NOT_SPECIFIED: "Not specified",
};

const CATEGORY_META = {
  REQUIRED_SKILLS: {
    id: "required_technical_skills",
    label: "Required Technical Skills",
    maxWeight: 40,
  },
  EXPERIENCE_PROJECTS: {
    id: "relevant_experience_projects",
    label: "Relevant Experience and Projects",
    maxWeight: 25,
  },
  PREFERRED_SKILLS: {
    id: "preferred_skills",
    label: "Preferred Skills",
    maxWeight: 15,
  },
  EDUCATION_QUALIFICATIONS: {
    id: "education_qualifications",
    label: "Education and Qualifications",
    maxWeight: 10,
  },
  ROLE_RESPONSIBILITIES: {
    id: "role_responsibilities",
    label: "Role and Responsibilities Alignment",
    maxWeight: 5,
  },
  SOFT_SKILLS: {
    id: "soft_skills",
    label: "Soft Skills",
    maxWeight: 5,
  },
};

const EVIDENCE_WEIGHTS = {
  PRACTICAL: 1.0,
  CLEAR_CONTRIBUTION: 0.85,
  PROJECT_ASSOCIATED: 0.7,
  DECLARED_REQUIRED: 0.6,
  DECLARED_PREFERRED: 0.6,
  WEAK_CONTEXT: 0.3,
  UNRELATED_MENTION: 0.0,
  MISSING: 0.0,
  SOFT_CONTEXTUAL: 1.0,
  SOFT_DECLARED: 0.4,
};

const METHODOLOGY_NOTE =
  "CareerAI Job Match Score is an internal, deterministic job-relevance heuristic independent of ATS Compatibility and Resume Quality scores. It evaluates alignment based solely on supplied resume and job description text and does not represent hiring probability or an employer decision.";

const COVERAGE_NOTE =
  "The 75% minimum assessment coverage threshold is an internal engineering safeguard evaluated before rounding. Category weights allocate evenly across applicable requirement groups before evaluation; only genuinely ambiguous or unassessable requirements sit outside assessable weight as Unverified (0 automatic credit), while missing candidate evidence remains assessable with 0 credit.";

const ELIGIBILITY_DISCLOSURE =
  "Mandatory eligibility is evaluated strictly from supplied resume and job description text; candidate-reported skills, dates, and qualifications are not independently verified.";

const roundTwo = (num) => Math.round(Number(num || 0) * 100) / 100;

module.exports = {
  ENGINE_VERSION,
  MIN_MATCH_COVERAGE,
  REQ_STATUS,
  ELIGIBILITY_STATUS,
  CATEGORY_META,
  EVIDENCE_WEIGHTS,
  METHODOLOGY_NOTE,
  COVERAGE_NOTE,
  ELIGIBILITY_DISCLOSURE,
  roundTwo,
};
