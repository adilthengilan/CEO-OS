import {
  ClientStatusEnum,
  LeadStatusEnum,
  ProjectDeliveryStatus,
  TaskStatusEnum,
  type Client,
  type Deal,
  type Division,
  type Lead,
  type Project,
  type Task,
} from '../../../../../shared/domain/models';
import { addFils } from '../../../../../shared/domain/money';
import type { DivisionContextSnapshot } from '../types/intelligence';

export interface DivisionBuildInput {
  readonly division: Division;
  readonly deals: readonly Deal[];
  readonly clients: readonly Client[];
  readonly leads: readonly Lead[];
  readonly projects: readonly Project[];
  readonly tasks: readonly Task[];
  readonly referenceIsoDate: string;
}

/**
 * Builds a privacy-safe operational snapshot for a single division while
 * strictly preserving its original divisionId and planning-target flags.
 */
export function buildDivisionContext(input: DivisionBuildInput): DivisionContextSnapshot {
  const { division, referenceIsoDate } = input;
  const divDeals = input.deals.filter((d) => d.divisionId === division.divisionId);
  const divClients = input.clients.filter((c) => c.divisionId === division.divisionId);
  const divLeads = input.leads.filter((l) => l.divisionId === division.divisionId);
  const divProjects = input.projects.filter((p) => p.divisionId === division.divisionId);
  const divTasks = input.tasks.filter((t) => t.divisionId === division.divisionId);

  const pendingTasks = divTasks.filter((t) => t.status !== TaskStatusEnum.Done);
  const overdueTasks = pendingTasks.filter((t) => t.deadline < referenceIsoDate);
  const blockedTasks = pendingTasks.filter((t) => t.status === TaskStatusEnum.Blocked);

  return {
    divisionId: division.divisionId,
    name: division.name,
    serviceLines: division.serviceLines,
    annualPlanningTargetFils: division.annualPlanningTargetFils,
    monthlyPlanningTargetFils: division.monthlyPlanningTargetFils,
    bookedFils: addFils(...divDeals.map((d) => d.bookedFils)),
    invoicedFils: addFils(...divDeals.map((d) => d.invoicedFils)),
    collectedFils: addFils(...divDeals.map((d) => d.collectedFils)),
    recognizedFils: addFils(...divDeals.map((d) => d.recognizedFils)),
    activeClientsCount: divClients.filter(
      (c) => c.status === ClientStatusEnum.Active || c.status === ClientStatusEnum.Onboarding,
    ).length,
    qualifiedLeadsCount: divLeads.filter((l) => l.status === LeadStatusEnum.Qualified).length,
    openLeadsCount: divLeads.filter((l) => l.status !== LeadStatusEnum.Disqualified).length,
    dealsCount: divDeals.length,
    activeProjectsCount: divProjects.filter(
      (p) => p.status !== ProjectDeliveryStatus.Completed,
    ).length,
    atRiskProjectsCount: divProjects.filter(
      (p) =>
        p.status === ProjectDeliveryStatus.AtRisk || p.status === ProjectDeliveryStatus.Delayed,
    ).length,
    pendingTasksCount: pendingTasks.length,
    overdueTasksCount: overdueTasks.length,
    blockedTasksCount: blockedTasks.length,
    isPlanningTargetData: true,
  };
}
