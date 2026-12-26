import type { DivisionId, DivisionScope } from '../../types/api';
import type { AutomationDefinition, AutomationExecution } from './types';

export interface AutomationQueryContext {
  readonly organizationId: string;
  readonly authorizedDivisions: readonly DivisionId[];
  readonly divisionScope?: DivisionScope;
}

/**
 * Repository contract designed so a future Firestore implementation can replace
 * InMemoryAutomationRepository without altering AutomationEngine logic.
 */
export interface AutomationRepository {
  save(definition: AutomationDefinition): AutomationDefinition;
  getById(automationId: string, ctx: AutomationQueryContext): AutomationDefinition | null;
  list(ctx: AutomationQueryContext): AutomationDefinition[];
  appendExecution(execution: AutomationExecution): AutomationExecution;
  listExecutions(automationId: string, ctx: AutomationQueryContext, limit?: number): AutomationExecution[];
}
