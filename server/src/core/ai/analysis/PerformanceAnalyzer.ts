import {
  formatBasisPointsPct,
  formatFilsAsAed,
} from '../../../../../shared/domain/money';
import type {
  CompanyContextSnapshot,
  PerformanceFinding,
  RevenueGapReport,
} from '../types/intelligence';

export function analyzePerformance(
  context: CompanyContextSnapshot,
  revenueGap: RevenueGapReport,
): PerformanceFinding[] {
  const findings: PerformanceFinding[] = [];

  // Revenue pacing finding
  if (revenueGap.remainingAnnualTargetFils > 0) {
    findings.push({
      id: 'FND-REV-GAP',
      category: 'revenue',
      severity: revenueGap.monthlyTargetGapFils > 0 ? 'warning' : 'positive',
      divisionId: context.divisionScope === 'all' ? 'shared' : context.divisionScope,
      title: `Remaining Annual Planning Gap: ${formatFilsAsAed(revenueGap.remainingAnnualTargetFils)}`,
      detail: `Based on ${revenueGap.elapsedMonthsBaseline} elapsed demo months, recognized revenue is ${formatFilsAsAed(revenueGap.currentRecognizedFils)} vs. ${formatFilsAsAed(revenueGap.annualTargetFils)} planning target. Reaching target in ${revenueGap.remainingMonthsBaseline} remaining months requires ${formatFilsAsAed(revenueGap.requiredMonthlyRunRateFils)}/month.`,
      basis: 'measured_demo_record',
    });
  }

  // Booked → Invoiced → Collected leakage check
  if (revenueGap.bookedToInvoicedGapFils > 0 || revenueGap.invoicedToCollectedGapFils > 0) {
    findings.push({
      id: 'FND-REV-STAGES',
      category: 'revenue',
      severity: 'info',
      divisionId: context.divisionScope === 'all' ? 'shared' : context.divisionScope,
      title: 'Revenue Stage Spread Between Booked, Invoiced & Collected',
      detail: `${formatFilsAsAed(revenueGap.bookedToInvoicedGapFils)} is booked but not yet invoiced; ${formatFilsAsAed(revenueGap.invoicedToCollectedGapFils)} is invoiced but not yet collected; ${formatFilsAsAed(revenueGap.collectedToRecognizedGapFils)} is collected ahead of recognition.`,
      basis: 'measured_demo_record',
    });
  }

  // Division pacing check
  for (const div of revenueGap.divisionContribution) {
    findings.push({
      id: `FND-DIV-${div.divisionId}`,
      category: 'division',
      severity: div.isUnderperforming ? 'warning' : 'positive',
      divisionId: div.divisionId,
      title: `${div.divisionName}: ${formatBasisPointsPct(div.attainmentBps)} of Annual Planning Target`,
      detail: `${div.divisionName} has recognized ${formatFilsAsAed(div.recognizedFils)} of its ${formatFilsAsAed(div.planningTargetFils)} planning target (${formatFilsAsAed(div.remainingTargetFils)} remaining).`,
      basis: 'measured_demo_record',
    });
  }

  // At-risk projects & overdue/blocked tasks
  if (context.operations.atRiskProjectsCount > 0) {
    findings.push({
      id: 'FND-OPS-PROJECTS',
      category: 'operations',
      severity: 'warning',
      divisionId: context.divisionScope === 'all' ? 'shared' : context.divisionScope,
      title: `${context.operations.atRiskProjectsCount} Active Project(s) Flagged At Risk`,
      detail: `Review milestone dependencies and client SLA blockers to avoid delaying invoicing and revenue recognition.`,
      basis: 'measured_demo_record',
    });
  }

  if (context.operations.overdueTasksCount > 0 || context.operations.blockedTasksCount > 0) {
    findings.push({
      id: 'FND-OPS-TASKS',
      category: 'operations',
      severity: 'critical',
      divisionId: context.divisionScope === 'all' ? 'shared' : context.divisionScope,
      title: `Execution Bottleneck: ${context.operations.overdueTasksCount} Overdue / ${context.operations.blockedTasksCount} Blocked Task(s)`,
      detail: `Resolve overdue or blocked deliverables before allocating additional pipeline load.`,
      basis: 'measured_demo_record',
    });
  }

  // At-risk departments
  const atRiskDepts = context.departments.filter((d) => d.status !== 'on_track');
  for (const dept of atRiskDepts) {
    findings.push({
      id: `FND-DEPT-${dept.key}`,
      category: dept.key === 'marketing' ? 'marketing' : dept.key === 'sales' ? 'sales' : 'operations',
      severity: dept.status === 'behind' ? 'critical' : 'warning',
      divisionId: dept.divisionId,
      title: `${dept.name} Department Status: ${dept.status.replace('_', ' ')}`,
      detail: `Department currently operates with ${dept.headcountHuman} human role(s) and ${dept.configuredAgentCount} configured spec-only agent(s).`,
      basis: 'measured_demo_record',
    });
  }

  // Sales pipeline snapshot
  findings.push({
    id: 'FND-SALES-PIPELINE',
    category: 'sales',
    severity: context.operations.qualifiedLeadsCount < 2 ? 'warning' : 'info',
    divisionId: context.divisionScope === 'all' ? 'shared' : context.divisionScope,
    title: `Sales Pipeline: ${context.operations.qualifiedLeadsCount} Qualified / ${context.operations.leadsCount} Total Leads`,
    detail: `Qualified lead volume relative to remaining annual target indicates a planning need to lift conversion velocity and cross-division referrals.`,
    basis: 'planning_assumption',
  });

  return findings;
}
