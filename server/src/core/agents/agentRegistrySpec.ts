import type { DivisionScope } from '../../types/api';

export interface AgentCapabilitySpec {
  readonly id: string;
  readonly codeName: string;
  readonly divisionScope: DivisionScope;
  readonly executionEnabled: false;
  readonly permittedTools: readonly string[];
  readonly requiresApprovalFor: readonly string[];
}

/**
 * Read-only registry specification for future Phase 3 AI agents.
 * No agent runtime is active in Phase 2.
 */
export const AGENT_REGISTRY_SPECS: readonly AgentCapabilitySpec[] = [
  {
    id: 'agent-spec-ceo',
    codeName: 'CEO Strategy Coordinator',
    divisionScope: 'all',
    executionEnabled: false,
    permittedTools: ['read_org_summary', 'draft_recommendation'],
    requiresApprovalFor: ['create_task', 'financial_adjustment', 'external_message'],
  },
  {
    id: 'agent-spec-tamkin-ops',
    codeName: 'Tamkin Setup Compliance Analyst',
    divisionScope: 'tamkin_express',
    executionEnabled: false,
    permittedTools: ['read_division_summary', 'draft_checklist'],
    requiresApprovalFor: ['client_contract_change', 'external_message', 'external_payment'],
  },
  {
    id: 'agent-spec-adziink-growth',
    codeName: 'Adziink Campaign & Tech Analyst',
    divisionScope: 'adziink',
    executionEnabled: false,
    permittedTools: ['read_division_summary', 'draft_brief'],
    requiresApprovalFor: ['ad_spend_change', 'external_message', 'client_contract_change'],
  },
];
