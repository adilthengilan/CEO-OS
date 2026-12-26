import { buildConsolidatedRevenueBreakdown } from '../../../shared/domain/isolation';
import type { ConsolidatedRevenueBreakdown } from '../../../shared/domain/models';
import { createInMemoryDemoRepositories } from '../../../shared/demo/inMemoryRepositories';
import { createDemoDatasetSnapshot } from '../../../shared/demo/seedDataset';
import type {
  CompanyDataRepositories,
  CreateGoalDemoInput,
  CreateTaskDemoInput,
  RepositoryQueryContext,
  UpdateGoalDemoInput,
  UpdateTaskDemoInput,
} from '../../../shared/repositories/contracts';
import { backendConfig } from '../config/env';

/**
 * Backend data service wrapping the replaceable repository layer.
 * In Phase 3, this uses the clearly labeled in-memory DEMO repository.
 * Replace `companyRepositories` with a verified database adapter in Phase 4+.
 */
export function createCompanyDataService(
  repositories: CompanyDataRepositories = createInMemoryDemoRepositories(
    createDemoDatasetSnapshot(backendConfig.organizationId),
  ),
) {
  return {
    repositories,

    async getRevenueSummary(ctx: RepositoryQueryContext): Promise<ConsolidatedRevenueBreakdown> {
      const [divisions, deals] = await Promise.all([
        repositories.divisions.list({
          organizationId: ctx.organizationId,
          authorizedDivisions: ctx.authorizedDivisions,
          divisionScope: 'all',
        }),
        repositories.deals.list({
          organizationId: ctx.organizationId,
          authorizedDivisions: ctx.authorizedDivisions,
          divisionScope: 'all',
        }),
      ]);

      return buildConsolidatedRevenueBreakdown({
        organizationId: ctx.organizationId,
        divisions,
        deals,
        authorizedDivisions: ctx.authorizedDivisions,
        requestedScope: ctx.divisionScope ?? 'all',
      });
    },

    createTaskDemo(input: CreateTaskDemoInput, ctx: RepositoryQueryContext, actorId: string) {
      return repositories.tasks.createDemo(input, ctx, actorId);
    },

    updateTaskDemo(id: string, patch: UpdateTaskDemoInput, ctx: RepositoryQueryContext) {
      return repositories.tasks.updateDemo(id, patch, ctx);
    },

    createGoalDemo(input: CreateGoalDemoInput, ctx: RepositoryQueryContext, actorId: string) {
      return repositories.goals.createDemo(input, ctx, actorId);
    },

    updateGoalDemo(id: string, patch: UpdateGoalDemoInput, ctx: RepositoryQueryContext) {
      return repositories.goals.updateDemo(id, patch, ctx);
    },
  };
}

export const companyDataService = createCompanyDataService();
