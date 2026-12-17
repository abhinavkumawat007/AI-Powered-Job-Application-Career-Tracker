const {
  CATEGORY_META,
  REQ_STATUS,
  roundTwo,
} = require("./jobMatchConfig");
const { stripBulletPrefix } = require("../resumeQuality/resumeContentParser");

/**
 * Evaluates Role and Responsibilities Alignment (5 points).
 * Allocates 5 points across explicit JD activity targets without double-scoring
 * bare skill tags or rewarding generic job titles.
 */
const matchResponsibilities = (cleanedParsedResume, parsedJd) => {
  const activities = parsedJd.responsibilities || [];

  if (activities.length === 0) {
    return {
      criterion: {
        id: "resp_activity_alignment",
        category: CATEGORY_META.ROLE_RESPONSIBILITIES.id,
        label: CATEGORY_META.ROLE_RESPONSIBILITIES.label,
        maxWeight: 5,
        applicableWeight: 0,
        assessableWeight: 0,
        earnedPoints: 0,
        normalizedScore: null,
        coverage: null,
        status: REQ_STATUS.NOT_APPLICABLE,
        inapplicableReason: "Job description did not state specific engineering responsibility activities.",
        matchedActivities: [],
        missingActivities: [],
        evidence: "Not applicable (no actionable responsibility clauses detected).",
      },
    };
  }

  // Only inspect descriptive work/project bullets (excludes generic header titles and skill tag lines)
  const practicalLines = [
    ...(cleanedParsedResume.sections?.experience?.lines || []),
    ...(cleanedParsedResume.sections?.projects?.lines || []),
  ]
    .map(stripBulletPrefix)
    .filter(
      (l) =>
        !/^(?:tech(?:nologies)?\s*stack|tools?|skills?\s*used)\s*:/i.test(l) &&
        l.split(/\s+/).length >= 5
    )
    .join("\n");

  const unitWeight = 5 / activities.length;
  let applicableWeight = 0;
  let assessableWeight = 0;
  let earnedPoints = 0;

  const matchedActivities = [];
  const missingActivities = [];

  for (const act of activities) {
    applicableWeight += unitWeight;
    assessableWeight += unitWeight;
    if (act.resumeRegex.test(practicalLines)) {
      earnedPoints += unitWeight;
      matchedActivities.push(act.label);
    } else {
      missingActivities.push(act.label);
    }
  }

  const normalizedScore =
    assessableWeight > 0 ? Math.round((earnedPoints / assessableWeight) * 100) : null;

  return {
    criterion: {
      id: "resp_activity_alignment",
      category: CATEGORY_META.ROLE_RESPONSIBILITIES.id,
      label: CATEGORY_META.ROLE_RESPONSIBILITIES.label,
      maxWeight: 5,
      applicableWeight,
      assessableWeight,
      earnedPoints,
      normalizedScore,
      coverage: 100,
      status:
        normalizedScore >= 70
          ? REQ_STATUS.MATCHED
          : normalizedScore > 0
          ? REQ_STATUS.PARTIALLY_SUPPORTED
          : REQ_STATUS.MISSING,
      matchedActivities,
      missingActivities,
      evidence: `${matchedActivities.length}/${activities.length} JD engineering activities supported by concrete resume bullets.`,
    },
  };
};

module.exports = {
  matchResponsibilities,
};
