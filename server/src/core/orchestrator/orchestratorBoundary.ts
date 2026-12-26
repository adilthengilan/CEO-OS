import { backendConfig } from '../../config/env';
import type { DivisionScope, IntelligenceBoundaryResponse } from '../../types/api';
import { evaluateApprovalGate } from '../approvals/approvalPolicy';

export interface OrchestratorBoundaryInput {
  readonly requestId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly departmentId?: string;
  readonly promptLength: number;
}

/**
 * Server-side boundary for the future AI CEO orchestration engine.
 * Intentionally returns an honest HTTP 501-backed response in Phase 2 rather
 * than generating fabricated AI responses or executing autonomous workflows.
 */
export function handleOrchestratorBoundary(
  input: OrchestratorBoundaryInput,
): IntelligenceBoundaryResponse {
  const gate = evaluateApprovalGate('autonomous_agent_run');

  return {
    status: 'orchestration_disabled_phase_1',
    requestId: input.requestId,
    organizationId: input.organizationId,
    divisionScope: input.divisionScope,
    receivedPromptLength: input.promptLength,
    aiKeyConfigured: backendConfig.aiOrchestrationKeyPresent,
    approvalRequired: gate.requiresHumanApproval as true,
    message:
      'Autonomous AI CEO execution is intentionally disabled in Phase 2. This request reached the server-side orchestration boundary safely with no API secrets exposed to the client. Connect the Phase 3 reasoning engine and authentication layer to enable live responses.',
  };
}
