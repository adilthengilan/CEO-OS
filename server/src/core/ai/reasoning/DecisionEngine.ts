import { formatFilsAsAed } from '../../../../../shared/domain/money';
import type { BusinessAnalysisResult } from '../analysis/BusinessAnalyzer';
import {
  IntelligenceRequestType,
  type CompanyContextSnapshot,
} from '../types/intelligence';

export interface DecisionSynthesis {
  readonly executiveSummary: string;
  readonly evidence: readonly string[];
  readonly assumptions: readonly string[];
  readonly risks: readonly string[];
}

export function synthesizeExecutiveDecision(params: {
  readonly requestType: IntelligenceRequestType;
  readonly prompt: string;
  readonly context: CompanyContextSnapshot;
  readonly analysis: BusinessAnalysisResult;
}): DecisionSynthesis {
  const { requestType, prompt, context, analysis } = params;
  const { revenueGap } = analysis;
  const scopeLabel =
    context.divisionScope === 'all'
      ? 'Adziink Group (All Divisions)'
      : context.divisionScope === 'adziink'
        ? 'Adziink Division'
        : 'Tamkin Express Division';

  const summaryByType: Record<IntelligenceRequestType, string> = {
    [IntelligenceRequestType.CompanyOverview]:
      `[DEMO AI OUTPUT] ${scopeLabel}: Recognized demo revenue is ${formatFilsAsAed(revenueGap.currentRecognizedFils)} against an annual planning target of ${formatFilsAsAed(revenueGap.annualTargetFils)} (${formatFilsAsAed(revenueGap.remainingAnnualTargetFils)} remaining). Active operations cover ${context.operations.activeClientsCount} client(s), ${context.operations.pendingTasksCount} pending task(s), and ${context.operations.pendingApprovalsCount} pending approval(s).`,
    [IntelligenceRequestType.RevenueAnalysis]:
      `[DEMO AI OUTPUT] Revenue Gap Analysis (${scopeLabel}): Booked ${formatFilsAsAed(revenueGap.currentBookedFils)} · Invoiced ${formatFilsAsAed(revenueGap.currentInvoicedFils)} · Collected ${formatFilsAsAed(revenueGap.currentCollectedFils)} · Recognized ${formatFilsAsAed(revenueGap.currentRecognizedFils)}. Monthly target gap is ${formatFilsAsAed(revenueGap.monthlyTargetGapFils)}; reaching annual target in ${revenueGap.remainingMonthsBaseline} remaining months requires ${formatFilsAsAed(revenueGap.requiredMonthlyRunRateFils)}/month.`,
    [IntelligenceRequestType.DivisionAnalysis]:
      `[DEMO AI OUTPUT] Division Performance (${scopeLabel}): ${analysis.underperformingDivisions.length > 0 ? `Below 75% YTD planning baseline: ${analysis.underperformingDivisions.join(', ')}.` : 'All scoped divisions are at or above baseline pace.'} Original division IDs and targets remain strictly separated.`,
    [IntelligenceRequestType.StrategicRecommendations]:
      `[DEMO AI OUTPUT] Generated structured recommendations for ${scopeLabel} focused on closing the ${formatFilsAsAed(revenueGap.remainingAnnualTargetFils)} planning gap. Zero actions have been executed.`,
    [IntelligenceRequestType.GenerateStrategy]:
      `[DEMO AI OUTPUT] Proposed executable-ready strategy blueprints for ${scopeLabel} grounded in demo revenue stages, department status, and pipeline counts. Human approval is required before turning any strategy into active work.`,
    [IntelligenceRequestType.GenerateTaskPlan]:
      `[DEMO AI OUTPUT] Decomposed strategic priorities for ${scopeLabel} into proposed draft tasks with suggested owners, efforts, and dependencies. No operational tasks have been created or assigned.`,
    [IntelligenceRequestType.BusinessQuestion]:
      `[DEMO AI OUTPUT] Planning response for "${prompt.slice(0, 120)}${prompt.length > 120 ? '…' : ''}" scoped to ${scopeLabel}: recognized ${formatFilsAsAed(revenueGap.currentRecognizedFils)} of ${formatFilsAsAed(revenueGap.annualTargetFils)} annual target, with ${analysis.hasOperationalBottleneck ? 'active operational risks requiring review first' : 'no overdue/blocked task alerts in current demo context'}.`,
  };

  const evidence: string[] = [
    `Organization: ${context.organizationName} (${context.organizationId})`,
    `Scope: ${context.divisionScope} · Context timestamp: ${context.contextTimestamp}`,
    `Planning target (NOT actual revenue): ${formatFilsAsAed(revenueGap.annualTargetFils)}/yr (${formatFilsAsAed(revenueGap.monthlyTargetFils)}/mo)`,
    `Demo deal totals (integer fils): Booked ${revenueGap.currentBookedFils}, Invoiced ${revenueGap.currentInvoicedFils}, Collected ${revenueGap.currentCollectedFils}, Recognized ${revenueGap.currentRecognizedFils}`,
    `Operations snapshot: ${context.operations.activeClientsCount} active client(s), ${context.operations.qualifiedLeadsCount}/${context.operations.leadsCount} qualified lead(s), ${context.operations.pendingTasksCount} pending task(s)`,
  ];

  const assumptions: string[] = [
    'Planning assumption: Revenue targets (AED 420K Business Setup, AED 360K Marketing, AED 220K Technology) are illustrative planning targets, not audited financial history.',
    'Planning assumption: Elapsed pacing baseline assumes 9 completed months (Jan–Sep) and 3 remaining months (Oct–Dec).',
    'Planning assumption: Estimated upside figures on recommendations are directional planning ranges, not guaranteed sales outcomes.',
  ];

  const risks: string[] = [
    'This output is produced by MockAIProvider (DEMO_AI), not a live language model.',
    'All underlying company numbers are clearly labeled DEMO DATA; real decisions require verified accounting and CRM records.',
    'Operational capacity risk: pursuing new acquisition campaigns while resolving at-risk projects may stretch delivery SLAs.',
  ];

  return {
    executiveSummary: summaryByType[requestType],
    evidence,
    assumptions,
    risks,
  };
}
