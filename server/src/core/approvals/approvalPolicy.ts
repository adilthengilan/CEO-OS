export type GatedActionCategory =
  | 'external_message'
  | 'external_payment'
  | 'financial_adjustment'
  | 'client_contract_change'
  | 'ad_spend_change'
  | 'autonomous_agent_run'
  | 'internal_task_draft';

export interface ApprovalGateDecision {
  readonly allowedAutomatically: boolean;
  readonly requiresHumanApproval: boolean;
  readonly reason: string;
}

const ALWAYS_GATED_ACTIONS = new Set<GatedActionCategory>([
  'external_message',
  'external_payment',
  'financial_adjustment',
  'client_contract_change',
  'ad_spend_change',
  'autonomous_agent_run',
]);

/**
 * Phase 2 fail-closed approval policy:
 * Zero external actions, payments, messages, or financial adjustments may run
 * without explicit human approval recorded in the audit trail.
 */
export function evaluateApprovalGate(category: GatedActionCategory): ApprovalGateDecision {
  if (ALWAYS_GATED_ACTIONS.has(category)) {
    return {
      allowedAutomatically: false,
      requiresHumanApproval: true,
      reason: `Action category "${category}" requires explicit human approval and is disabled for autonomous execution.`,
    };
  }
  return {
    allowedAutomatically: false,
    requiresHumanApproval: true,
    reason: 'Autonomous execution is disabled in Phase 2; actions remain advisory drafts only.',
  };
}
