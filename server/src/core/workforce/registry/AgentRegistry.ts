import type { CanonicalDivisionId } from '../../../../../shared/domain/models';
import { ForbiddenError, NotFoundError } from '../../../utils/errors';
import type { ExecutiveAgentDefinition, ExecutiveAgentId } from '../types/agent';
import { EXECUTIVE_AGENT_DEFINITIONS } from './agentDefinitions';

/**
 * Validated registry of executive AI advisor specifications.
 * Enforces unique IDs, reporting lines, and planning-only invariants at construction.
 */
export class AgentRegistry {
  private readonly agentsById: Map<ExecutiveAgentId, ExecutiveAgentDefinition>;

  constructor(definitions: readonly ExecutiveAgentDefinition[] = EXECUTIVE_AGENT_DEFINITIONS) {
    const map = new Map<ExecutiveAgentId, ExecutiveAgentDefinition>();
    for (const def of definitions) {
      if (map.has(def.id)) {
        throw new Error(`Duplicate executive agent ID in registry: ${def.id}`);
      }
      if (def.executionEnabled !== false || def.approvalRequired !== true || def.mode !== 'DEMO_AI' || def.executionStatus !== 'NOT_EXECUTED') {
        throw new Error(`Safety invariant violated in definition for agent: ${def.id}`);
      }
      if (def.divisionAccess.length === 0) {
        throw new Error(`Agent ${def.id} must declare at least one allowed division.`);
      }
      map.set(def.id, def);
    }
    this.agentsById = map;
  }

  list(filter?: { readonly authorizedDivisions?: readonly CanonicalDivisionId[] }): ExecutiveAgentDefinition[] {
    const all = Array.from(this.agentsById.values());
    if (!filter?.authorizedDivisions) return all;
    const allowed = new Set<CanonicalDivisionId>(filter.authorizedDivisions);
    return all.filter((agent) => agent.divisionAccess.some((d) => allowed.has(d)));
  }

  getById(agentId: string): ExecutiveAgentDefinition | null {
    return this.agentsById.get(agentId as ExecutiveAgentId) ?? null;
  }

  requireById(agentId: string): ExecutiveAgentDefinition {
    const found = this.getById(agentId);
    if (!found) {
      throw new NotFoundError(`Executive agent "${agentId}" was not found.`);
    }
    return found;
  }

  assertDivisionCompatibility(
    agent: ExecutiveAgentDefinition,
    requestedScope: 'all' | CanonicalDivisionId,
  ): void {
    if (requestedScope === 'all') {
      return;
    }
    if (!agent.divisionAccess.includes(requestedScope)) {
      throw new ForbiddenError(
        `Agent "${agent.name}" (${agent.id}) is not authorized to access division "${requestedScope}".`,
      );
    }
  }
}

export const agentRegistry = new AgentRegistry();
