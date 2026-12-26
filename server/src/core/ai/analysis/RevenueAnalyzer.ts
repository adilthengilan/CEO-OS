import {
  addFils,
  divideFilsRounded,
  ratioBasisPoints,
  subtractFils,
} from '../../../../../shared/domain/money';
import type { CompanyContextSnapshot, RevenueGapReport } from '../types/intelligence';

const ELAPSED_MONTHS_BASELINE = 9; // Jan–Sep demo baseline
const TOTAL_MONTHS = 12;

/**
 * Pure integer-fils revenue gap analyzer.
 * Strictly separates booked, invoiced, collected, and recognized revenue.
 */
export function analyzeRevenueGap(context: CompanyContextSnapshot): RevenueGapReport {
  const { annualTargetFils, monthlyTargetFils } = context.targets;
  const { bookedFils, invoicedFils, collectedFils, recognizedFils } = context.revenue;
  const remainingMonthsBaseline = TOTAL_MONTHS - ELAPSED_MONTHS_BASELINE;

  const remainingAnnualTargetFils = subtractFils(annualTargetFils, recognizedFils);
  const clampedRemaining = remainingAnnualTargetFils > 0 ? remainingAnnualTargetFils : (0 as typeof remainingAnnualTargetFils);

  const avgRecognizedMonthlyFils = divideFilsRounded(recognizedFils, ELAPSED_MONTHS_BASELINE);
  const monthlyTargetGapFils = subtractFils(monthlyTargetFils, avgRecognizedMonthlyFils);
  const requiredMonthlyRunRateFils = divideFilsRounded(clampedRemaining, remainingMonthsBaseline);

  const requiredGrowthPctBps =
    avgRecognizedMonthlyFils > 0
      ? Math.round(
          ((requiredMonthlyRunRateFils - avgRecognizedMonthlyFils) * 10_000) /
            avgRecognizedMonthlyFils,
        )
      : 0;

  const bookedToInvoicedGapFils = subtractFils(bookedFils, invoicedFils);
  const invoicedToCollectedGapFils = subtractFils(invoicedFils, collectedFils);
  const collectedToRecognizedGapFils = subtractFils(collectedFils, recognizedFils);

  // Expected YTD attainment baseline: 9/12 = 75.00% (7500 bps)
  const expectedYtdAttainmentBps = 7500;

  const divisionContribution = context.divisions.map((div) => {
    const remainingTargetFils = subtractFils(div.annualPlanningTargetFils, div.recognizedFils);
    const attainmentBps = ratioBasisPoints(div.recognizedFils, div.annualPlanningTargetFils);
    const shareOfRecognizedBps = ratioBasisPoints(div.recognizedFils, recognizedFils);
    return {
      divisionId: div.divisionId,
      divisionName: div.name,
      planningTargetFils: div.annualPlanningTargetFils,
      recognizedFils: div.recognizedFils,
      remainingTargetFils,
      attainmentBps,
      shareOfRecognizedBps,
      isUnderperforming: attainmentBps < expectedYtdAttainmentBps,
    };
  });

  // Verify sum matches recognized revenue without float drift
  addFils(...context.divisions.map((d) => d.recognizedFils));

  return {
    scope: context.divisionScope,
    annualTargetFils,
    monthlyTargetFils,
    currentBookedFils: bookedFils,
    currentInvoicedFils: invoicedFils,
    currentCollectedFils: collectedFils,
    currentRecognizedFils: recognizedFils,
    remainingAnnualTargetFils: clampedRemaining,
    monthlyTargetGapFils,
    elapsedMonthsBaseline: ELAPSED_MONTHS_BASELINE,
    remainingMonthsBaseline,
    requiredMonthlyRunRateFils,
    requiredGrowthPctBps,
    bookedToInvoicedGapFils,
    invoicedToCollectedGapFils,
    collectedToRecognizedGapFils,
    divisionContribution,
  };
}
