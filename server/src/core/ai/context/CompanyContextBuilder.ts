import {
  ApprovalStatusEnum,
  ClientStatusEnum,
  LeadStatusEnum,
  ProjectDeliveryStatus,
  TaskStatusEnum,
  type CanonicalDivisionId,
  type DivisionFilterScope,
} from '../../../../../shared/domain/models';
import {
  buildConsolidatedRevenueBreakdown,
  INITIAL_REVENUE_STREAM_TARGETS,
} from '../../../../../shared/domain/isolation';
import { addFils } from '../../../../../shared/domain/money';
import type { CompanyDataRepositories } from '../../../../../shared/repositories/contracts';
import type { CompanyContextSnapshot } from '../types/intelligence';
import { buildDivisionContext } from './DivisionContextBuilder';

export interface BuildCompanyContextParams {
  readonly repositories: CompanyDataRepositories;
  readonly organizationId: string;
  readonly authorizedDivisions: readonly CanonicalDivisionId[];
  readonly divisionScope: DivisionFilterScope;
  readonly referenceDate?: Date;
}

/**
 * Retrieves authorized, tenant-isolated company data strictly through the
 * repository interfaces. Strips sensitive personal data (emails, contact names
 * of leads/users, credentials) before passing context to any AI provider.
 */
export async function buildCompanyContext(
  params: BuildCompanyContextParams,
): Promise<CompanyContextSnapshot> {
  const { repositories, organizationId, authorizedDivisions, divisionScope } = params;
  const now = params.referenceDate ?? new Date();
  const contextTimestamp = now.toISOString();
  const referenceIsoDate = contextTimestamp.slice(0, 10);

  const queryCtx = {
    organizationId,
    authorizedDivisions,
    divisionScope,
  };

  const [
    orgs,
    divisions,
    departments,
    goals,
    initiatives,
    tasks,
    clients,
    leads,
    deals,
    projects,
    approvals,
  ] = await Promise.all([
    repositories.organizations.list({ organizationId, authorizedDivisions, divisionScope: 'all' }),
    repositories.divisions.list(queryCtx),
    repositories.departments.list(queryCtx),
    repositories.goals.list(queryCtx),
    repositories.listSupporting.initiatives(queryCtx),
    repositories.tasks.list(queryCtx),
    repositories.clients.list(queryCtx),
    repositories.leads.list(queryCtx),
    repositories.deals.list(queryCtx),
    repositories.listSupporting.projects(queryCtx),
    repositories.approvals.list(queryCtx),
  ]);

  const org = orgs[0];
  const revenueBreakdown = buildConsolidatedRevenueBreakdown({
    organizationId,
    divisions,
    deals,
    authorizedDivisions,
    requestedScope: divisionScope,
    streamTargets: INITIAL_REVENUE_STREAM_TARGETS,
  });

  const divisionSnapshots = divisions.map((div) =>
    buildDivisionContext({
      division: div,
      deals,
      clients,
      leads,
      projects,
      tasks,
      referenceIsoDate,
    }),
  );

  const pendingTasks = tasks.filter((t) => t.status !== TaskStatusEnum.Done);
  const overdueTasks = pendingTasks.filter((t) => t.deadline < referenceIsoDate);
  const blockedTasks = pendingTasks.filter((t) => t.status === TaskStatusEnum.Blocked);
  const completedTasks = tasks.filter((t) => t.status === TaskStatusEnum.Done);

  const annualTargetFils =
    divisionScope === 'all' && org
      ? org.annualRevenueTargetFils
      : addFils(...divisions.map((d) => d.annualPlanningTargetFils));
  const monthlyTargetFils =
    divisionScope === 'all' && org
      ? org.monthlyRevenueTargetFils
      : addFils(...divisions.map((d) => d.monthlyPlanningTargetFils));

  return {
    contextTimestamp,
    organizationId,
    organizationName: org?.name ?? 'Adziink Group',
    divisionScope,
    currency: 'AED',
    fiscalYear: org?.fiscalYear ?? 2026,
    isDemoData: true,
    isPlanningTargetData: true,
    targets: {
      annualTargetFils,
      monthlyTargetFils,
      streamTargets: revenueBreakdown.streamTargets.map((s) => ({
        stream: s.stream,
        label: s.label,
        primaryDivisionId: s.primaryDivisionId,
        annualPlanningTargetFils: s.annualPlanningTargetFils,
        monthlyPlanningTargetFils: s.monthlyPlanningTargetFils,
      })),
    },
    revenue: revenueBreakdown.totals,
    divisions: divisionSnapshots,
    departments: departments.map((d) => ({
      key: d.key,
      name: d.name,
      divisionId: d.divisionId,
      status: d.status,
      monthlyBudgetFils: d.monthlyBudgetFils,
      headcountHuman: d.headcountHuman,
      configuredAgentCount: d.configuredAgentCount,
    })),
    operations: {
      activeClientsCount: clients.filter(
        (c) => c.status === ClientStatusEnum.Active || c.status === ClientStatusEnum.Onboarding,
      ).length,
      leadsCount: leads.length,
      qualifiedLeadsCount: leads.filter((l) => l.status === LeadStatusEnum.Qualified).length,
      dealsCount: deals.length,
      activeProjectsCount: projects.filter((p) => p.status !== ProjectDeliveryStatus.Completed)
        .length,
      atRiskProjectsCount: projects.filter(
        (p) =>
          p.status === ProjectDeliveryStatus.AtRisk || p.status === ProjectDeliveryStatus.Delayed,
      ).length,
      pendingTasksCount: pendingTasks.length,
      overdueTasksCount: overdueTasks.length,
      blockedTasksCount: blockedTasks.length,
      completedTasksCount: completedTasks.length,
      pendingApprovalsCount: approvals.filter((a) => a.status === ApprovalStatusEnum.Pending).length,
    },
    goals: goals.map((g) => ({
      id: g.id,
      title: g.title,
      divisionId: g.divisionId,
      horizon: g.horizon,
      status: g.status,
      targetValueFils: g.targetValueFils,
      currentValueFils: g.currentValueFils,
      dueDate: g.dueDate,
      isPlanningTarget: g.isPlanningTarget,
    })),
    initiatives: initiatives.map((i) => ({
      id: i.id,
      title: i.title,
      divisionId: i.divisionId,
      departmentKey: i.departmentKey,
      status: i.status,
      progressPct: i.progressPct,
      targetDate: i.targetDate,
    })),
    taskSummaries: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      divisionId: t.divisionId,
      departmentKey: t.departmentKey,
      priority: t.priority,
      status: t.status,
      deadline: t.deadline,
      isOverdue: t.status !== TaskStatusEnum.Done && t.deadline < referenceIsoDate,
    })),
  };
}
