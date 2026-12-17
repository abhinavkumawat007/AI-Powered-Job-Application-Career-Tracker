const ENGINE_VERSION = "resume-quality-v1.1.0";
const MIN_QUALITY_COVERAGE = 75; // Unrounded percentage; internal engineering safeguard

const STATUS = {
  PASSED: "Passed",
  PARTIALLY_PASSED: "Partially passed",
  FAILED: "Failed",
  UNVERIFIED: "Unverified",
  NOT_APPLICABLE: "Not applicable",
};

const CAREER_STAGE = {
  EARLY_CAREER: "early_career",
  EXPERIENCED: "experienced",
  UNCERTAIN: "uncertain",
};

const CATEGORY_META = {
  EXPERIENCE_PROJECTS: {
    id: "experience_projects",
    label: "Experience and Project Descriptions",
    maxWeight: 25,
  },
  PRACTICAL_SKILLS: {
    id: "practical_skills",
    label: "Practical Skill Evidence",
    maxWeight: 20,
  },
  ACHIEVEMENTS_IMPACT: {
    id: "achievements_impact",
    label: "Achievements and Impact",
    maxWeight: 20,
  },
  WRITING_CLARITY: {
    id: "writing_clarity",
    label: "Clarity and Professional Writing",
    maxWeight: 15,
  },
  COMPLETENESS_ORG: {
    id: "completeness_organization",
    label: "Completeness and Organization",
    maxWeight: 10,
  },
  EDUCATION_QUALIFICATIONS: {
    id: "education_qualifications",
    label: "Education and Qualifications",
    maxWeight: 10,
  },
};

const CRITERIA_WEIGHTS = {
  // 1. Experience & Project Descriptions (25)
  exp_purpose_scope: 6,
  exp_responsibilities: 7,
  exp_methods_tools: 6,
  exp_technical_depth: 6,

  // 2. Practical Skill Evidence (20)
  skl_dedicated_inventory: 5,
  skl_practical_context: 10,
  skl_section_alignment: 5,

  // 3. Achievements & Impact (20)
  ach_concrete_outcomes: 10,
  ach_impact_evidence_depth: 10,

  // 4. Clarity & Professional Writing (15)
  wrt_substance_clarity: 6,
  wrt_uniqueness_conciseness: 5,
  wrt_grammar_nuance: 4, // Always Unverified in deterministic engine

  // 5. Completeness & Organization (10)
  org_populated_sections: 5,
  org_logical_grouping: 5,

  // 6. Education & Qualifications (10)
  edu_academic_clarity: 7,
  edu_certifications_training: 3, // Strictly optional (Not applicable when absent)
};

const METHODOLOGY_NOTE =
  "CareerAI Resume Quality Score is a deterministic, role-independent content heuristic evaluating resume clarity, evidence depth, and completeness. It is NOT a recruiter rating, ATS parseability score, hiring probability, or guarantee of employment, and cannot independently verify candidate-reported achievements.";

const COVERAGE_NOTE =
  "The 75% minimum assessment coverage threshold and meaningful-content gate are internal engineering safeguards (not industry standards). Unverified criteria (such as nuanced grammar/semantics or unrecognized external technology stacks) receive zero automatic points and are excluded from assessable weight.";

const BOUNDARY_NOTES = [
  "Experience & Projects measures role/project purpose, personal contributions, tools/methods used, and technical engineering depth.",
  "Practical Skill Evidence measures contextual integration of skills in work/projects versus list-only or bare mentions, without rewarding raw skill counts or aliases.",
  "Achievements & Impact evaluates deliverables, resolved engineering problems, reliability/testing outcomes, research, and non-trivial metrics while deduplicating equivalent claims.",
  "Writing Quality checks substance over filler and contextual keyword repetition without deducting for concise resume bullet fragments or duplicating ATS layout/heading checks.",
  "Completeness & Organization checks section substance and content grouping without duplicating ATS Compatibility parseability checks or penalizing page count.",
];

const roundTwo = (num) => Math.round(Number(num || 0) * 100) / 100;

const createQualityCheck = ({
  id,
  category,
  maxWeight,
  earnedPoints = 0,
  status,
  evidence,
  explanation,
  recommendation = null,
  inapplicableReason = null,
}) => ({
  id,
  category,
  maxWeight,
  earnedPoints: roundTwo(earnedPoints),
  status,
  evidence,
  explanation,
  recommendation,
  ...(inapplicableReason ? { inapplicableReason } : {}),
});

module.exports = {
  ENGINE_VERSION,
  MIN_QUALITY_COVERAGE,
  STATUS,
  CAREER_STAGE,
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  METHODOLOGY_NOTE,
  COVERAGE_NOTE,
  BOUNDARY_NOTES,
  roundTwo,
  createQualityCheck,
};
