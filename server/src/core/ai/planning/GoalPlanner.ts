import { divideFilsRounded } from '../../../../../shared/domain/money';
import type {
  CompanyContextSnapshot,
  GoalPlanSuggestion,
  RevenueGapReport,
} from '../types/intelligence';

export function planSuggestedGoals(
  context: CompanyContextSnapshot,
  revenueGap: RevenueGapReport,
): GoalPlanSuggestion[] {
  const suggestions: GoalPlanSuggestion[] = [];

  if (revenueGap.remainingAnnualTargetFils > 0) {
    suggestions.push({
      id: 'GPLAN-MONTHLY-PACING',
      title: 'Required Remaining Monthly Run-Rate Target',
      divisionId: context.divisionScope === 'all' ? 'shared' : context.divisionScope,
      horizon: 'monthly',
      targetValueFils: revenueGap.requiredMonthlyRunRateFils,
      rationale:
        'Derived directly from remaining annual planning target divided equally over remaining baseline months.',
      isPlanningAssumption: true,
    });
  }

  for (const div of revenueGap.divisionContribution) {
    if (div.remainingTargetFils > 0) {
      suggestions.push({
        id: `GPLAN-QTR-${div.divisionId}`,
        title: `${div.divisionName} Remaining Annual Gap Target`,
        divisionId: div.divisionId,
        horizon: 'division',
        targetValueFils: divideFilsRounded(div.remainingTargetFils, 1),
        rationale: `Keeps ${div.divisionName} planning accountability isolated without merging targets across divisions.`,
        isPlanningAssumption: true,
      });
    }
  }

  return suggestions;
}
