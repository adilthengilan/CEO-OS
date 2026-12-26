import type {
  CompanyContextSnapshot,
  PerformanceFinding,
  RevenueGapReport,
} from '../types/intelligence';
import { analyzePerformance } from './PerformanceAnalyzer';
import { analyzeRevenueGap } from './RevenueAnalyzer';

export interface BusinessAnalysisResult {
  readonly revenueGap: RevenueGapReport;
  readonly findings: readonly PerformanceFinding[];
  readonly underperformingDivisions: readonly string[];
  readonly hasOperationalBottleneck: boolean;
}

export function analyzeBusinessSituation(context: CompanyContextSnapshot): BusinessAnalysisResult {
  const revenueGap = analyzeRevenueGap(context);
  const findings = analyzePerformance(context, revenueGap);
  const underperformingDivisions = revenueGap.divisionContribution
    .filter((d) => d.isUnderperforming)
    .map((d) => d.divisionName);

  const hasOperationalBottleneck =
    context.operations.overdueTasksCount > 0 ||
    context.operations.blockedTasksCount > 0 ||
    context.operations.atRiskProjectsCount > 0;

  return {
    revenueGap,
    findings,
    underperformingDivisions,
    hasOperationalBottleneck,
  };
}
