const FLOAT_EPSILON = 1e-6;

const isStrictFiniteNumber = (value) =>
  typeof value === "number" && Number.isFinite(value);

const roundTwo = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const roundPrecision = (value, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
};

const clampScore = (value) => Math.min(100, Math.max(0, value));

const SCORE_RANGE_DISCLOSURE =
  "Beta internal heuristic range showing the minimum confirmed score (if unverified checks score 0) to maximum possible score (if unverified checks pass fully). Not a statistical confidence interval, hiring probability, or commercial ATS score.";

const buildInvalidTransparencyResult = (
  reason = "Invalid or missing non-numeric scoring totals (expected finite numbers satisfying 0 <= E <= A <= W)."
) => ({
  invariantValid: false,
  invariantError: reason,
  score: null,
  scoreRange: null,
  assessmentStatus: "insufficient_evidence",
  assessmentCoverage: 0,
  rawCoverage: 0,
  isBetaHeuristic: true,
  heuristicDisclosure: SCORE_RANGE_DISCLOSURE,
  totals: {
    confirmedEarnedPoints: null,
    rawEarnedPoints: null,
    applicableWeight: null,
    assessableWeight: null,
    unverifiedWeight: null,
  },
});

/**
 * Computes transparent score ranges and invariant-checked totals across
 * deterministic engines without silently masking arithmetic defects or
 * coercing null/non-numeric values into zero.
 */
const computeScoreTransparency = ({
  earnedPoints,
  applicableWeight,
  assessableWeight,
  gatePassed = true,
  unavailableStatus = "insufficient_evidence",
  minCoverageThreshold = 75,
} = {}) => {
  if (
    !isStrictFiniteNumber(earnedPoints) ||
    !isStrictFiniteNumber(assessableWeight) ||
    !isStrictFiniteNumber(applicableWeight) ||
    !isStrictFiniteNumber(minCoverageThreshold)
  ) {
    return buildInvalidTransparencyResult();
  }

  const E = earnedPoints;
  const A = assessableWeight;
  const W = applicableWeight;

  // Reject broken invariants (0 <= E <= A <= W) cleanly with tiny IEEE-754 noise tolerance
  const isValidInvariant =
    E >= -FLOAT_EPSILON &&
    A >= -FLOAT_EPSILON &&
    W >= -FLOAT_EPSILON &&
    E <= A + FLOAT_EPSILON &&
    A <= W + FLOAT_EPSILON;

  if (!isValidInvariant) {
    return buildInvalidTransparencyResult(
      "Invalid or inconsistent scoring totals (violates 0 <= E <= A <= W)."
    );
  }

  // Clamp tiny IEEE-754 drift within FLOAT_EPSILON only
  const safeE = Math.max(0, E);
  const safeA = Math.max(safeE, A);
  const safeW = Math.max(safeA, W);
  const unverified = Math.max(0, safeW - safeA);

  const rawCoverage = safeW > 0 ? (safeA / safeW) * 100 : 0;
  const assessmentCoverage = Math.round(rawCoverage);

  const totals = {
    confirmedEarnedPoints: roundTwo(safeE),
    rawEarnedPoints: roundTwo(safeE),
    applicableWeight: roundTwo(safeW),
    assessableWeight: roundTwo(safeA),
    unverifiedWeight: roundTwo(unverified),
  };

  if (
    !gatePassed ||
    safeW <= FLOAT_EPSILON ||
    safeA <= FLOAT_EPSILON ||
    rawCoverage < minCoverageThreshold
  ) {
    return {
      invariantValid: true,
      invariantError: null,
      score: null,
      scoreRange: null,
      assessmentStatus: !gatePassed ? unavailableStatus : "insufficient_evidence",
      assessmentCoverage,
      rawCoverage: roundTwo(rawCoverage),
      isBetaHeuristic: true,
      heuristicDisclosure: SCORE_RANGE_DISCLOSURE,
      totals,
    };
  }

  const rawAssessed = clampScore((safeE / safeA) * 100);
  const assessedPerformance = clampScore(Math.round(rawAssessed));
  const isExact = unverified <= FLOAT_EPSILON;

  let min;
  let max;
  let rawMin;
  let rawMax;
  let displayText;

  if (isExact) {
    min = assessedPerformance;
    max = assessedPerformance;
    rawMin = roundTwo(rawAssessed);
    rawMax = roundTwo(rawAssessed);
    displayText = `${assessedPerformance}`;
  } else {
    const exactLower = clampScore((safeE / safeW) * 100);
    const exactUpper = clampScore(((safeE + unverified) / safeW) * 100);
    rawMin = roundTwo(exactLower);
    rawMax = roundTwo(exactUpper);

    // Outward integer bounds prevent fractional unverified uncertainty (e.g. 99.6–100) from collapsing to 100–100
    min = clampScore(Math.floor(exactLower + 1e-9));
    max = clampScore(Math.ceil(exactUpper - 1e-9));
    if (min === max && exactUpper - exactLower > FLOAT_EPSILON) {
      if (min > 0 && exactLower < max) min = Math.floor(exactLower);
      else if (max < 100 && exactUpper > min) max = Math.ceil(exactUpper);
    }

    const needDecimal =
      exactUpper - exactLower < 2 &&
      (Math.abs(exactLower - Math.round(exactLower)) > 0.01 ||
        Math.abs(exactUpper - Math.round(exactUpper)) > 0.01 ||
        min === max);
    if (needDecimal) {
      const fMin = roundPrecision(exactLower, 1);
      const fMax = roundPrecision(exactUpper, 1);
      displayText = fMin === fMax ? `${roundPrecision(exactLower, 2)}–${roundPrecision(exactUpper, 2)}` : `${fMin}–${fMax}`;
    } else {
      displayText = `${min}–${max}`;
    }
  }

  return {
    invariantValid: true,
    invariantError: null,
    score: assessedPerformance,
    scoreRange: {
      min,
      max,
      rawMin,
      rawMax,
      displayText,
      isExact,
      assessedPerformance,
      rawAssessedPerformance: roundTwo(rawAssessed),
      confirmedEarnedPoints: roundTwo(safeE),
      applicableWeight: roundTwo(safeW),
      assessableWeight: roundTwo(safeA),
      unverifiedWeight: roundTwo(unverified),
    },
    assessmentStatus: "completed",
    assessmentCoverage,
    rawCoverage: roundTwo(rawCoverage),
    isBetaHeuristic: true,
    heuristicDisclosure: SCORE_RANGE_DISCLOSURE,
    totals,
  };
};

module.exports = {
  FLOAT_EPSILON,
  SCORE_RANGE_DISCLOSURE,
  isStrictFiniteNumber,
  computeScoreTransparency,
  roundTwo,
};
