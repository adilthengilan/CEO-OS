import {
  AgentKind,
  GoalStatusEnum,
  TaskStatusEnum,
  VerificationStatusEnum,
  type BaseEntity,
  type CompanyGoal,
  type Task,
} from '../domain/models';
import { filterByOrganizationAndDivision } from '../domain/isolation';
import { aedToFils } from '../domain/money';
import type {
  CompanyDataRepositories,
  CreateGoalDemoInput,
  CreateTaskDemoInput,
  RepositoryQueryContext,
  UpdateGoalDemoInput,
  UpdateTaskDemoInput,
} from '../repositories/contracts';
import { createDemoDatasetSnapshot, type DemoDatasetSnapshot } from './seedDataset';

function applyCommonFilters<T extends BaseEntity<string>>(
  records: readonly T[],
  ctx: RepositoryQueryContext,
  dateSelector?: (record: T) => string,
): T[] {
  const scoped = filterByOrganizationAndDivision(records, {
    organizationId: ctx.organizationId,
    authorizedDivisions: ctx.authorizedDivisions,
    requestedScope: ctx.divisionScope ?? 'all',
    includeSharedInSingleDivision: false,
  });

  return scoped.filter((record) => {
    if (ctx.status && record.status !== ctx.status) return false;
    if (dateSelector && (ctx.fromDate || ctx.toDate)) {
      const value = dateSelector(record).slice(0, 10);
      if (ctx.fromDate && value < ctx.fromDate) return false;
      if (ctx.toDate && value > ctx.toDate) return false;
    }
    return true;
  });
}

let seq = 1;
function nextDemoId(prefix: string): string {
  seq += 1;
  return `${prefix}-DEMO-${String(seq).padStart(4, '0')}`;
}

/**
 * In-memory replaceable demo implementation of all 12 repository interfaces.
 * Safe for development and testing — makes zero external database calls.
 * Clearly marks all runtime writes as `dataOrigin: 'demo_runtime'`.
 */
export function createInMemoryDemoRepositories(
  initialSnapshot: DemoDatasetSnapshot = createDemoDatasetSnapshot(),
): CompanyDataRepositories {
  const store: DemoDatasetSnapshot = structuredClone(initialSnapshot);

  return {
    organizations: {
      async list(ctx) {
        return applyCommonFilters(store.organizations, ctx);
      },
      async getById(id, ctx) {
        const list = applyCommonFilters(store.organizations, ctx);
        return list.find((org) => org.id === id) ?? null;
      },
    },

    divisions: {
      async list(ctx) {
        return applyCommonFilters(store.divisions, ctx);
      },
    },

    departments: {
      async list(ctx) {
        return applyCommonFilters(store.departments, ctx);
      },
    },

    agents: {
      async list(ctx) {
        return applyCommonFilters(store.agents, ctx);
      },
    },

    goals: {
      async list(ctx) {
        return applyCommonFilters(store.goals, ctx, (g) => g.dueDate);
      },
      async createDemo(input: CreateGoalDemoInput, ctx, actorId) {
        const now = new Date().toISOString();
        const goal: CompanyGoal = {
          id: nextDemoId('GOL'),
          organizationId: ctx.organizationId,
          divisionId: input.divisionId,
          title: input.title.trim(),
          description: (input.description ?? '').trim(),
          horizon: input.horizon,
          departmentKey: input.departmentKey,
          targetValueFils:
            input.unit === 'AED' ? aedToFils(input.targetValueAed ?? 0) : undefined,
          currentValueFils:
            input.unit === 'AED' ? aedToFils(input.currentValueAed ?? 0) : undefined,
          targetNumeric: input.unit !== 'AED' ? (input.targetNumeric ?? 0) : undefined,
          currentNumeric: input.unit !== 'AED' ? (input.currentNumeric ?? 0) : undefined,
          unit: input.unit,
          dueDate: input.dueDate,
          ownerName: input.ownerName.trim(),
          isPlanningTarget: true,
          createdAt: now,
          updatedAt: now,
          createdBy: actorId,
          status: GoalStatusEnum.OnTrack,
          dataOrigin: 'demo_runtime',
        };
        store.goals.unshift(goal);
        return goal;
      },
      async updateDemo(id: string, patch: UpdateGoalDemoInput, ctx) {
        const idx = store.goals.findIndex(
          (g) => g.id === id && g.organizationId === ctx.organizationId,
        );
        if (idx === -1) return null;
        const existing = store.goals[idx];
        const allowed = applyCommonFilters([existing], {
          ...ctx,
          divisionScope: 'all',
        });
        if (allowed.length === 0) return null;

        const updated: CompanyGoal = {
          ...existing,
          title: patch.title !== undefined ? patch.title.trim() : existing.title,
          description:
            patch.description !== undefined ? patch.description.trim() : existing.description,
          status: patch.status ?? existing.status,
          dueDate: patch.dueDate ?? existing.dueDate,
          targetValueFils:
            patch.targetValueAed !== undefined && existing.unit === 'AED'
              ? aedToFils(patch.targetValueAed)
              : existing.targetValueFils,
          currentValueFils:
            patch.currentValueAed !== undefined && existing.unit === 'AED'
              ? aedToFils(patch.currentValueAed)
              : existing.currentValueFils,
          targetNumeric: patch.targetNumeric ?? existing.targetNumeric,
          currentNumeric: patch.currentNumeric ?? existing.currentNumeric,
          updatedAt: new Date().toISOString(),
          dataOrigin: 'demo_runtime',
        };
        store.goals[idx] = updated;
        return updated;
      },
    },

    tasks: {
      async list(ctx) {
        return applyCommonFilters(store.tasks, ctx, (t) => t.deadline);
      },
      async createDemo(input: CreateTaskDemoInput, ctx, actorId) {
        const now = new Date().toISOString();
        const task: Task = {
          id: nextDemoId('TSK'),
          organizationId: ctx.organizationId,
          divisionId: input.divisionId,
          title: input.title.trim(),
          description: (input.description ?? '').trim(),
          departmentKey: input.departmentKey,
          assigneeId: input.assigneeId ?? 'unassigned',
          assigneeName: input.assigneeName.trim(),
          assigneeKind: input.assigneeKind ?? AgentKind.Human,
          priority: input.priority,
          deadline: input.deadline,
          expectedOutput: (input.expectedOutput ?? 'Deliverable documented').trim(),
          dependencies: [],
          verificationStatus: VerificationStatusEnum.Pending,
          sourceGoalId: input.sourceGoalId,
          createdAt: now,
          updatedAt: now,
          createdBy: actorId,
          status: TaskStatusEnum.Backlog,
          dataOrigin: 'demo_runtime',
        };
        store.tasks.unshift(task);
        return task;
      },
      async updateDemo(id: string, patch: UpdateTaskDemoInput, ctx) {
        const idx = store.tasks.findIndex(
          (t) => t.id === id && t.organizationId === ctx.organizationId,
        );
        if (idx === -1) return null;
        const existing = store.tasks[idx];
        const allowed = applyCommonFilters([existing], {
          ...ctx,
          divisionScope: 'all',
        });
        if (allowed.length === 0) return null;

        const updated: Task = {
          ...existing,
          title: patch.title !== undefined ? patch.title.trim() : existing.title,
          description:
            patch.description !== undefined ? patch.description.trim() : existing.description,
          divisionId: patch.divisionId ?? existing.divisionId,
          departmentKey: patch.departmentKey ?? existing.departmentKey,
          assigneeId: patch.assigneeId !== undefined ? patch.assigneeId.trim() : existing.assigneeId,
          assigneeName:
            patch.assigneeName !== undefined ? patch.assigneeName.trim() : existing.assigneeName,
          priority: patch.priority ?? existing.priority,
          status: patch.status ?? existing.status,
          deadline: patch.deadline ?? existing.deadline,
          expectedOutput:
            patch.expectedOutput !== undefined
              ? patch.expectedOutput.trim()
              : existing.expectedOutput,
          verificationStatus: patch.verificationStatus ?? existing.verificationStatus,
          updatedAt: new Date().toISOString(),
          dataOrigin: 'demo_runtime',
        };
        store.tasks[idx] = updated;
        return updated;
      },
    },

    clients: {
      async list(ctx) {
        return applyCommonFilters(store.clients, ctx, (c) => c.createdAt);
      },
    },

    leads: {
      async list(ctx) {
        return applyCommonFilters(store.leads, ctx, (l) => l.createdAt);
      },
    },

    deals: {
      async list(ctx) {
        return applyCommonFilters(store.deals, ctx, (d) => d.expectedOrClosedDate);
      },
    },

    approvals: {
      async list(ctx) {
        return applyCommonFilters(store.approvals, ctx, (a) => a.createdAt);
      },
    },

    decisions: {
      async list(ctx) {
        return applyCommonFilters(store.decisions, ctx, (d) => d.decidedAt);
      },
    },

    kpis: {
      async list(ctx) {
        return applyCommonFilters(store.kpis, ctx, (k) => k.updatedAt);
      },
    },

    listSupporting: {
      async users(ctx) {
        return applyCommonFilters(store.users, ctx);
      },
      async employees(ctx) {
        return applyCommonFilters(store.employees, ctx);
      },
      async initiatives(ctx) {
        return applyCommonFilters(store.initiatives, ctx, (i) => i.targetDate);
      },
      async projects(ctx) {
        return applyCommonFilters(store.projects, ctx, (p) => p.dueDate);
      },
      async auditEvents(ctx) {
        return applyCommonFilters(store.auditEvents, ctx, (e) => e.createdAt);
      },
    },
  };
}
