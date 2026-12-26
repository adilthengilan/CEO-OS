import type { AutomationQueryContext, AutomationRepository } from './AutomationRepository';
import type { AutomationDefinition, AutomationExecution } from './types';

function matchesDivisionScope(
  record: { divisionScope: string; responsibleDivision?: string },
  ctx: AutomationQueryContext,
): boolean {
  const scope = ctx.divisionScope ?? 'all';
  if (scope !== 'all') {
    if (record.divisionScope === 'all' || record.responsibleDivision === 'shared') {
      return (
        ctx.authorizedDivisions.includes('adziink') &&
        ctx.authorizedDivisions.includes('tamkin_express')
      );
    }
    return record.divisionScope === scope || record.responsibleDivision === scope;
  }

  if (record.divisionScope === 'all' || record.responsibleDivision === 'shared') {
    return (
      ctx.authorizedDivisions.includes('adziink') &&
      ctx.authorizedDivisions.includes('tamkin_express')
    );
  }
  return ctx.authorizedDivisions.includes(record.divisionScope as 'adziink' | 'tamkin_express');
}

export class InMemoryAutomationRepository implements AutomationRepository {
  private readonly definitions = new Map<string, AutomationDefinition>();
  private readonly executions = new Map<string, AutomationExecution[]>();

  save(definition: AutomationDefinition): AutomationDefinition {
    this.definitions.set(definition.automationId, definition);
    return definition;
  }

  getById(automationId: string, ctx: AutomationQueryContext): AutomationDefinition | null {
    const found = this.definitions.get(automationId);
    if (!found) return null;
    if (found.organizationId !== ctx.organizationId) return null;
    if (!matchesDivisionScope(found, ctx)) return null;
    return found;
  }

  list(ctx: AutomationQueryContext): AutomationDefinition[] {
    return Array.from(this.definitions.values())
      .filter((def) => def.organizationId === ctx.organizationId)
      .filter((def) => matchesDivisionScope(def, ctx))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  appendExecution(execution: AutomationExecution): AutomationExecution {
    const list = this.executions.get(execution.automationId) ?? [];
    list.unshift(execution);
    if (list.length > 100) {
      list.length = 100;
    }
    this.executions.set(execution.automationId, list);
    return execution;
  }

  listExecutions(
    automationId: string,
    ctx: AutomationQueryContext,
    limit = 25,
  ): AutomationExecution[] {
    const def = this.getById(automationId, ctx);
    if (!def) return [];
    return (this.executions.get(automationId) ?? []).slice(0, Math.min(Math.max(limit, 1), 100));
  }
}
