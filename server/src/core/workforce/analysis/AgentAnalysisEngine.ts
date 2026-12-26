import type { FilsAmount } from '../../../../../shared/domain/models';
import {
  addFils,
  formatBasisPointsPct,
  formatFilsAsAed,
  ratioBasisPoints,
  subtractFils,
} from '../../../../../shared/domain/money';
import { analyzeBusinessSituation } from '../../ai/analysis/BusinessAnalyzer';
import { buildProposedStrategies } from '../../ai/planning/StrategyPlanner';
import { buildProposedTasks } from '../../ai/planning/TaskPlanner';
import { generateRecommendations } from '../../ai/reasoning/RecommendationEngine';
import type {
  CompanyContextSnapshot,
  PerformanceFinding,
  ProposedStrategy,
  ProposedTask,
  RevenueGapReport,
  StrategicRecommendationItem,
} from '../../ai/types/intelligence';
import type {
  AgentConsultationResponse,
  AgentContextView,
  AgentDependencyNote,
  AgentKpiInsight,
  ExecutiveAgentDefinition,
} from '../types/agent';

function getBookedTotalFils(context: AgentContextView): FilsAmount {
  const fromDivs = context.snapshot.divisions.map(
    (d) => (d.bookedFils ?? 0) as FilsAmount,
  );
  return addFils(...fromDivs);
}

function getAuthorizedDivisionMetrics(context: AgentContextView, divisionId: 'adziink' | 'tamkin_express') {
  const div = context.snapshot.divisions.find((d) => d.divisionId === divisionId);
  const planningTargetFils = (div?.annualPlanningTargetFils ?? 0) as FilsAmount;
  const recognizedFils = (div?.recognizedFils ?? 0) as FilsAmount;
  const remainingRaw = subtractFils(planningTargetFils, recognizedFils);
  const remainingTargetFils = (remainingRaw > 0 ? remainingRaw : 0) as FilsAmount;
  const attainmentBps =
    planningTargetFils > 0 ? ratioBasisPoints(recognizedFils, planningTargetFils) : 0;
  return {
    div,
    planningTargetFils,
    recognizedFils,
    remainingTargetFils,
    attainmentBps,
    isUnderperforming: attainmentBps < 7500,
  };
}

function buildSpecialistSummary(
  agent: ExecutiveAgentDefinition,
  prompt: string,
  context: AgentContextView,
): string {
  const { snapshot } = context;
  const ops = snapshot.operations;
  const qSuffix = prompt.trim()
    ? ` Inquiry: "${prompt.trim().slice(0, 100)}${prompt.trim().length > 100 ? '…' : ''}".`
    : '';

  switch (agent.id) {
    case 'ai-coo':
      return `[DEMO AI OUTPUT · ${agent.name}] ${ops.pendingTasksCount} pending task(s), ${ops.overdueTasksCount} overdue, ${ops.blockedTasksCount} blocked, and ${ops.atRiskProjectsCount} at-risk project(s) across ${context.effectiveDivisionScope}.${qSuffix}`;
    case 'ai-cfo': {
      const rev = snapshot.revenue!;
      const targets = snapshot.targets!;
      return `[DEMO AI OUTPUT · ${agent.name}] Consolidated demo financials (${context.effectiveDivisionScope}): Booked ${formatFilsAsAed(rev.bookedFils)}, Invoiced ${formatFilsAsAed(rev.invoicedFils)}, Collected ${formatFilsAsAed(rev.collectedFils)}, Recognized ${formatFilsAsAed(rev.recognizedFils)} vs. ${formatFilsAsAed(targets.annualTargetFils)} annual planning target (original division IDs preserved).${qSuffix}`;
    }
    case 'ai-cro': {
      const bookedFils = getBookedTotalFils(context);
      return `[DEMO AI OUTPUT · ${agent.name}] Pipeline shows ${ops.qualifiedLeadsCount}/${ops.leadsCount} qualified lead(s) and ${ops.dealsCount} deal(s) totaling ${formatFilsAsAed(bookedFils)} booked in demo data.${qSuffix}`;
    }
    case 'ai-cmo':
      return `[DEMO AI OUTPUT · ${agent.name}] Adziink marketing review: focus B2B retainer acquisition toward the AED 360,000 marketing planning target (${ops.qualifiedLeadsCount} qualified lead(s) in current scope).${qSuffix}`;
    case 'ai-cto':
      return `[DEMO AI OUTPUT · ${agent.name}] Adziink technology view: ${ops.activeProjectsCount} active project(s) and ${snapshot.taskSummaries.length} scoped technology task(s). Prioritize milestone clarity to align delivery with invoicing.${qSuffix}`;
    case 'ai-chro': {
      const totalHumans = snapshot.departments.reduce((s, d) => s + d.headcountHuman, 0);
      const totalSpecs = snapshot.departments.reduce((s, d) => s + d.configuredAgentCount, 0);
      return `[DEMO AI OUTPUT · ${agent.name}] Organization tracks ${totalHumans} human seat(s) alongside ${totalSpecs} spec-only AI role(s) across ${snapshot.departments.length} department(s), with ${ops.pendingTasksCount} open task(s).${qSuffix}`;
    }
    case 'ai-customer-success':
      return `[DEMO AI OUTPUT · ${agent.name}] ${ops.activeClientsCount} active client(s) in scope with ${ops.atRiskProjectsCount} delivery risk project(s) requiring proactive human retention oversight.${qSuffix}`;
    case 'ai-business-setup': {
      const tamkin = getAuthorizedDivisionMetrics(context, 'tamkin_express');
      return `[DEMO AI OUTPUT · ${agent.name}] Tamkin Express strictly isolated view: ${formatFilsAsAed(tamkin.recognizedFils)} recognized against AED 420,000 Business Setup planning target, with ${ops.activeClientsCount} active client(s).${qSuffix}`;
    }
  }
}

function buildKpiInsights(
  agent: ExecutiveAgentDefinition,
  context: AgentContextView,
  revenueGap: RevenueGapReport | null,
): AgentKpiInsight[] {
  const { snapshot } = context;
  const ops = snapshot.operations;

  switch (agent.id) {
    case 'ai-coo':
      return [
        {
          kpiKey: 'overdue_tasks',
          label: 'Overdue Tasks',
          currentSummary: `${ops.overdueTasksCount} overdue / ${ops.blockedTasksCount} blocked`,
          status: ops.overdueTasksCount > 0 || ops.blockedTasksCount > 0 ? 'critical' : 'on_track',
          basis: 'measured_demo_record',
        },
        {
          kpiKey: 'at_risk_projects',
          label: 'At-Risk Projects',
          currentSummary: `${ops.atRiskProjectsCount} of ${ops.activeProjectsCount} active`,
          status: ops.atRiskProjectsCount > 0 ? 'at_risk' : 'on_track',
          basis: 'measured_demo_record',
        },
      ];
    case 'ai-cfo': {
      const gap = revenueGap!;
      const targets = snapshot.targets!;
      const attainment = gap.divisionContribution.reduce((sum, d) => sum + d.recognizedFils, 0);
      const pct =
        targets.annualTargetFils > 0
          ? Math.round((attainment * 10_000) / targets.annualTargetFils)
          : 0;
      return [
        {
          kpiKey: 'recognized_attainment',
          label: 'Recognized Target Attainment',
          currentSummary: `${formatBasisPointsPct(pct)} (${formatFilsAsAed(gap.currentRecognizedFils)})`,
          status: pct >= 7500 ? 'on_track' : 'at_risk',
          basis: 'measured_demo_record',
        },
        {
          kpiKey: 'receivables_gap',
          label: 'Invoiced-to-Collected Gap',
          currentSummary: formatFilsAsAed(gap.invoicedToCollectedGapFils),
          status: gap.invoicedToCollectedGapFils > 0 ? 'at_risk' : 'on_track',
          basis: 'measured_demo_record',
        },
      ];
    }
    case 'ai-cro':
      return [
        {
          kpiKey: 'qualified_leads',
          label: 'Qualified Leads',
          currentSummary: `${ops.qualifiedLeadsCount} qualified / ${ops.leadsCount} total`,
          status: ops.qualifiedLeadsCount >= 2 ? 'on_track' : 'at_risk',
          basis: 'measured_demo_record',
        },
        {
          kpiKey: 'booked_revenue',
          label: 'Booked Revenue (Demo)',
          currentSummary: formatFilsAsAed(getBookedTotalFils(context)),
          status: 'informational',
          basis: 'measured_demo_record',
        },
      ];
    case 'ai-cmo': {
      const adz = getAuthorizedDivisionMetrics(context, 'adziink');
      return [
        {
          kpiKey: 'marketing_target_gap',
          label: 'Adziink Planning Gap',
          currentSummary: formatFilsAsAed(adz.remainingTargetFils),
          status: adz.remainingTargetFils > 0 ? 'at_risk' : 'on_track',
          basis: 'planning_assumption',
        },
        {
          kpiKey: 'adziink_open_leads',
          label: 'Open Leads (Adziink)',
          currentSummary: `${ops.leadsCount} open`,
          status: ops.leadsCount > 0 ? 'informational' : 'at_risk',
          basis: 'measured_demo_record',
        },
      ];
    }
    case 'ai-cto':
      return [
        {
          kpiKey: 'tech_active_projects',
          label: 'Active Tech Projects',
          currentSummary: `${ops.activeProjectsCount} active`,
          status: 'informational',
          basis: 'measured_demo_record',
        },
        {
          kpiKey: 'tech_overdue_tasks',
          label: 'Overdue Tech Tasks',
          currentSummary: `${snapshot.taskSummaries.filter((t) => t.isOverdue).length} overdue`,
          status: snapshot.taskSummaries.some((t) => t.isOverdue) ? 'at_risk' : 'on_track',
          basis: 'measured_demo_record',
        },
      ];
    case 'ai-chro': {
      const humans = snapshot.departments.reduce((s, d) => s + d.headcountHuman, 0);
      const atRisk = snapshot.departments.filter((d) => d.status !== 'on_track').length;
      return [
        {
          kpiKey: 'tasks_per_human',
          label: 'Open Tasks per Human Seat',
          currentSummary: humans > 0 ? (ops.pendingTasksCount / humans).toFixed(1) : '0.0',
          status: 'informational',
          basis: 'planning_assumption',
        },
        {
          kpiKey: 'at_risk_departments',
          label: 'At-Risk Departments',
          currentSummary: `${atRisk} department(s)`,
          status: atRisk > 0 ? 'at_risk' : 'on_track',
          basis: 'measured_demo_record',
        },
      ];
    }
    case 'ai-customer-success':
      return [
        {
          kpiKey: 'active_clients',
          label: 'Active Clients',
          currentSummary: `${ops.activeClientsCount} active`,
          status: 'informational',
          basis: 'measured_demo_record',
        },
        {
          kpiKey: 'delivery_risk_projects',
          label: 'Projects Threatening SLA',
          currentSummary: `${ops.atRiskProjectsCount} flagged`,
          status: ops.atRiskProjectsCount > 0 ? 'at_risk' : 'on_track',
          basis: 'measured_demo_record',
        },
      ];
    case 'ai-business-setup': {
      const tamkin = getAuthorizedDivisionMetrics(context, 'tamkin_express');
      return [
        {
          kpiKey: 'tamkin_attainment',
          label: 'Tamkin Planning Attainment',
          currentSummary: tamkin.div
            ? `${formatBasisPointsPct(tamkin.attainmentBps)} of AED 420,000 plan`
            : 'N/A',
          status: tamkin.isUnderperforming ? 'at_risk' : 'on_track',
          basis: 'measured_demo_record',
        },
        {
          kpiKey: 'tamkin_active_clients',
          label: 'Tamkin Active Clients',
          currentSummary: `${ops.activeClientsCount} active`,
          status: 'informational',
          basis: 'measured_demo_record',
        },
      ];
    }
  }
}

function buildDependencies(agent: ExecutiveAgentDefinition): AgentDependencyNote[] {
  const deps: Record<ExecutiveAgentDefinition['id'], AgentDependencyNote[]> = {
    'ai-coo': [
      {
        fromAgentId: 'ai-coo',
        targetDepartment: 'finance',
        description: 'Confirm project milestone sign-offs before invoicing.',
        priority: 'high',
      },
    ],
    'ai-cfo': [
      {
        fromAgentId: 'ai-cfo',
        targetDepartment: 'sales',
        description: 'Verify expected close dates for booked-to-invoiced pacing.',
        priority: 'high',
      },
      {
        fromAgentId: 'ai-cfo',
        targetDepartment: 'operations',
        description: 'Track delivery milestones holding back recognized revenue.',
        priority: 'medium',
      },
    ],
    'ai-cro': [
      {
        fromAgentId: 'ai-cro',
        targetDepartment: 'marketing',
        description: 'Align lead qualification criteria for B2B inbound campaigns.',
        priority: 'high',
      },
    ],
    'ai-cmo': [
      {
        fromAgentId: 'ai-cmo',
        targetDepartment: 'sales',
        description: 'Feedback loop on qualified lead conversion and proposal drop-off.',
        priority: 'high',
      },
    ],
    'ai-cto': [
      {
        fromAgentId: 'ai-cto',
        targetDepartment: 'finance',
        description: 'Bind technical acceptance milestones to scheduled billing invoices.',
        priority: 'medium',
      },
    ],
    'ai-chro': [
      {
        fromAgentId: 'ai-chro',
        targetDepartment: 'operations',
        description: 'Validate workload distribution across human leads before scaling intake.',
        priority: 'medium',
      },
    ],
    'ai-customer-success': [
      {
        fromAgentId: 'ai-customer-success',
        targetDepartment: 'sales',
        description: 'Hand off post-incorporation Tamkin Express accounts for Adziink proposals.',
        priority: 'high',
      },
    ],
    'ai-business-setup': [
      {
        fromAgentId: 'ai-business-setup',
        targetDepartment: 'finance',
        description: 'Separate government pass-through fees from recognized consultancy revenue.',
        priority: 'high',
      },
    ],
  };

  return deps[agent.id];
}

function buildOperationalSnapshotForPlanners(context: AgentContextView): CompanyContextSnapshot {
  const { snapshot } = context;
  const zeroFils = 0 as FilsAmount;
  return {
    ...snapshot,
    targets: snapshot.targets ?? {
      annualTargetFils: zeroFils,
      monthlyTargetFils: zeroFils,
      streamTargets: [],
    },
    revenue: snapshot.revenue ?? {
      bookedFils: zeroFils,
      invoicedFils: zeroFils,
      collectedFils: zeroFils,
      recognizedFils: zeroFils,
    },
    divisions: snapshot.divisions.map((div) => ({
      ...div,
      annualPlanningTargetFils: (div.annualPlanningTargetFils ?? 0) as FilsAmount,
      monthlyPlanningTargetFils: (div.monthlyPlanningTargetFils ?? 0) as FilsAmount,
      bookedFils: (div.bookedFils ?? 0) as FilsAmount,
      invoicedFils: (div.invoicedFils ?? 0) as FilsAmount,
      collectedFils: (div.collectedFils ?? 0) as FilsAmount,
      recognizedFils: (div.recognizedFils ?? 0) as FilsAmount,
    })),
    departments: snapshot.departments.map((d) => ({
      ...d,
      monthlyBudgetFils: (d.monthlyBudgetFils ?? 0) as FilsAmount,
    })),
    goals: snapshot.goals.map((g) => ({
      ...g,
      targetValueFils: (g.targetValueFils ?? 0) as FilsAmount,
      currentValueFils: (g.currentValueFils ?? 0) as FilsAmount,
    })),
  };
}

function buildScopedOperationalFindings(context: AgentContextView): PerformanceFinding[] {
  const { snapshot } = context;
  const findings: PerformanceFinding[] = [];
  const divId = context.effectiveDivisionScope === 'all' ? 'shared' : context.effectiveDivisionScope;

  if (snapshot.operations.atRiskProjectsCount > 0) {
    findings.push({
      id: 'FND-OPS-PROJECTS',
      category: 'operations',
      severity: 'warning',
      divisionId: divId,
      title: `${snapshot.operations.atRiskProjectsCount} Active Project(s) Flagged At Risk`,
      detail: 'Review milestone dependencies and delivery blockers to protect client SLA commitments.',
      basis: 'measured_demo_record',
    });
  }

  if (snapshot.operations.overdueTasksCount > 0 || snapshot.operations.blockedTasksCount > 0) {
    findings.push({
      id: 'FND-OPS-TASKS',
      category: 'operations',
      severity: 'critical',
      divisionId: divId,
      title: `Execution Bottleneck: ${snapshot.operations.overdueTasksCount} Overdue / ${snapshot.operations.blockedTasksCount} Blocked Task(s)`,
      detail: 'Resolve overdue or blocked deliverables before increasing operational intake.',
      basis: 'measured_demo_record',
    });
  }

  for (const dept of snapshot.departments.filter((d) => d.status !== 'on_track')) {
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

  return findings;
}

/**
 * Reuses Phase 4 analysis, recommendation, strategy, and task planners strictly
 * bounded to the selected specialist agent's authorized scope and finance tier.
 */
export function buildAgentAnalysisPayload(params: {
  readonly requestId: string;
  readonly agent: ExecutiveAgentDefinition;
  readonly prompt: string;
  readonly context: AgentContextView;
}): Omit<
  AgentConsultationResponse,
  'provider' | 'mode' | 'disclaimer' | 'generatedAt' | 'approvalRequired' | 'executionStatus'
> {
  const { requestId, agent, prompt, context } = params;
  const deptSet = new Set<string>(agent.departmentScope);
  const isCompanyWide = deptSet.has('company');

  let revenueGap: RevenueGapReport | null = null;
  let findings: PerformanceFinding[] = [];
  let recommendations: StrategicRecommendationItem[] = [];
  let proposedStrategies: ProposedStrategy[] = [];
  let proposedTasks: ProposedTask[] = [];

  if (context.financeAccessScope === 'consolidated') {
    const analysis = analyzeBusinessSituation(context.snapshot as CompanyContextSnapshot);
    revenueGap = analysis.revenueGap;
    findings = analysis.findings.filter(
      (f) =>
        (f.divisionId === 'shared' || context.allowedDivisions.includes(f.divisionId)) &&
        (f.category === 'revenue' || f.category === 'division'),
    );
    recommendations = generateRecommendations(
      context.snapshot as CompanyContextSnapshot,
      analysis.revenueGap,
    );
    proposedStrategies = buildProposedStrategies(
      context.snapshot as CompanyContextSnapshot,
      analysis.revenueGap,
    );
    proposedTasks = buildProposedTasks(
      context.snapshot as CompanyContextSnapshot,
      proposedStrategies,
    );
  } else {
    const plannerSnapshot = buildOperationalSnapshotForPlanners(context);
    const analysis = analyzeBusinessSituation(plannerSnapshot);

    const rawRecs = generateRecommendations(plannerSnapshot, analysis.revenueGap).filter(
      (r) => r.id !== 'REC-PIPELINE-CASH' && (isCompanyWide || deptSet.has(r.departmentKey)),
    );
    const rawStrategies = buildProposedStrategies(plannerSnapshot, analysis.revenueGap).filter(
      (s) => isCompanyWide || deptSet.has(s.departmentKey),
    );
    const rawTasks = buildProposedTasks(plannerSnapshot, rawStrategies).filter(
      (t) =>
        t.id !== 'PTSK-GOV-APPROVALS' &&
        (isCompanyWide || deptSet.has(t.departmentKey)),
    );

    recommendations = rawRecs;
    proposedStrategies = rawStrategies;
    proposedTasks = rawTasks;
    findings = buildScopedOperationalFindings(context);

    if (context.financeAccessScope === 'division_scoped') {
      if (agent.id === 'ai-cro') {
        findings.push({
          id: 'FND-SALES-PIPELINE',
          category: 'sales',
          severity: context.snapshot.operations.qualifiedLeadsCount < 2 ? 'warning' : 'info',
          divisionId:
            context.effectiveDivisionScope === 'all' ? 'shared' : context.effectiveDivisionScope,
          title: `Sales Pipeline: ${context.snapshot.operations.qualifiedLeadsCount} Qualified / ${context.snapshot.operations.leadsCount} Total Leads`,
          detail: `Pipeline booked total in authorized scope: ${formatFilsAsAed(getBookedTotalFils(context))}.`,
          basis: 'measured_demo_record',
        });
      } else if (agent.id === 'ai-cmo') {
        const adz = getAuthorizedDivisionMetrics(context, 'adziink');
        findings.push({
          id: 'FND-DIV-adziink',
          category: 'division',
          severity: adz.isUnderperforming ? 'warning' : 'positive',
          divisionId: 'adziink',
          title: `Adziink: ${formatBasisPointsPct(adz.attainmentBps)} of Annual Planning Target`,
          detail: `Adziink planning gap is ${formatFilsAsAed(adz.remainingTargetFils)} against ${formatFilsAsAed(adz.planningTargetFils)}.`,
          basis: 'measured_demo_record',
        });
      } else if (agent.id === 'ai-business-setup') {
        const tmk = getAuthorizedDivisionMetrics(context, 'tamkin_express');
        findings.push({
          id: 'FND-DIV-tamkin_express',
          category: 'division',
          severity: tmk.isUnderperforming ? 'warning' : 'positive',
          divisionId: 'tamkin_express',
          title: `Tamkin Express: ${formatBasisPointsPct(tmk.attainmentBps)} of Annual Planning Target`,
          detail: `Tamkin Express has recognized ${formatFilsAsAed(tmk.recognizedFils)} of its ${formatFilsAsAed(tmk.planningTargetFils)} planning target.`,
          basis: 'measured_demo_record',
        });
      }
    }
  }

  const evidence: string[] = [
    `Agent: ${agent.name} (${agent.id}) · Reporting Line: ${agent.reportingLine}`,
    `Organization: ${context.organizationName} (${context.organizationId})`,
    `Authorized Division Scope: ${context.effectiveDivisionScope} · Allowed: ${context.allowedDivisions.join(', ')}`,
    `Department Scope: ${agent.departmentScope.join(', ')}`,
    `Finance Access Scope: ${context.financeAccessScope}`,
    `Context timestamp: ${context.contextTimestamp}`,
    ...(context.financeAccessScope === 'consolidated' && revenueGap
      ? revenueGap.divisionContribution.map(
          (d) =>
            `${d.divisionName} (${d.divisionId}): Recognized ${formatFilsAsAed(d.recognizedFils)} / Planning Target ${formatFilsAsAed(d.planningTargetFils)}`,
        )
      : []),
  ];

  const assumptions = [
    context.financeAccessScope === 'consolidated'
      ? 'All revenue targets (Business Setup AED 420K, Marketing AED 360K, Technology AED 220K) are illustrative planning targets, not actual revenue.'
      : 'All underlying operational, scope, and planning indicators reflect clearly labeled demo preview data, not verified live company actuals.',
    'Specialist output is deterministic DEMO_AI from seeded demo repositories, not live LLM analysis.',
  ];

  const risks = [
    'Recommendations remain unexecuted proposals until explicit human approval is recorded.',
    'Real operational, staffing, or financial decisions require verified production records.',
  ];

  return {
    requestId,
    agentId: agent.id,
    agentName: agent.name,
    role: agent.role,
    organizationId: context.organizationId,
    divisionScope: context.effectiveDivisionScope,
    contextTimestamp: context.contextTimestamp,
    executiveSummary: buildSpecialistSummary(agent, prompt, context),
    findings,
    recommendations,
    proposedStrategies,
    proposedTasks,
    kpiInsights: buildKpiInsights(agent, context, revenueGap),
    evidence,
    assumptions,
    risks,
    dependencies: buildDependencies(agent),
  };
}
