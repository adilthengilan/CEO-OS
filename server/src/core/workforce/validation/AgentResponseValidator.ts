import { AppError } from '../../../utils/errors';
import type {
  AgentConsultationResponse,
  ConsolidatedBriefingResponse,
} from '../types/agent';

/**
 * Validates specialist agent consultation output and enforces planning-only invariants.
 */
export function validateAgentResponse(
  payload: AgentConsultationResponse,
): AgentConsultationResponse {
  if (!payload || typeof payload !== 'object') {
    throw new AppError({
      message: 'Agent provider returned an invalid response object.',
      statusCode: 500,
      code: 'AGENT_RESPONSE_VALIDATION_ERROR',
    });
  }

  if (
    (payload.mode !== 'DEMO_AI' && payload.mode !== 'LIVE_AI') ||
    payload.executionStatus !== 'NOT_EXECUTED' ||
    payload.approvalRequired !== true ||
    (payload.executionEnabled as unknown) === true
  ) {
    throw new AppError({
      message:
        'Safety policy violation: agent output must remain DEMO_AI or LIVE_AI, NOT_EXECUTED, executionEnabled=false, and require human approval.',
      statusCode: 500,
      code: 'AGENT_SAFETY_VIOLATION',
    });
  }

  const requiredLabel = payload.mode === 'LIVE_AI' ? 'LIVE AI OUTPUT' : 'DEMO AI OUTPUT';
  if (
    typeof payload.requestId !== 'string' ||
    typeof payload.agentId !== 'string' ||
    typeof payload.agentName !== 'string' ||
    typeof payload.role !== 'string' ||
    typeof payload.provider !== 'string' ||
    typeof payload.organizationId !== 'string' ||
    typeof payload.executiveSummary !== 'string' ||
    !payload.executiveSummary.includes(requiredLabel)
  ) {
    throw new AppError({
      message: `Agent response failed required field or ${requiredLabel} label validation.`,
      statusCode: 500,
      code: 'AGENT_RESPONSE_VALIDATION_ERROR',
    });
  }

  if (
    !Array.isArray(payload.findings) ||
    !Array.isArray(payload.recommendations) ||
    !Array.isArray(payload.proposedStrategies) ||
    !Array.isArray(payload.proposedTasks) ||
    !Array.isArray(payload.kpiInsights) ||
    !Array.isArray(payload.evidence) ||
    !Array.isArray(payload.assumptions) ||
    !Array.isArray(payload.risks) ||
    !Array.isArray(payload.dependencies)
  ) {
    throw new AppError({
      message: 'Agent response collections failed schema validation.',
      statusCode: 500,
      code: 'AGENT_RESPONSE_VALIDATION_ERROR',
    });
  }

  for (const rec of payload.recommendations) {
    if (rec.executionStatus !== 'NOT_EXECUTED') {
      throw new AppError({
        message: 'Agent recommendation executionStatus must be NOT_EXECUTED.',
        statusCode: 500,
        code: 'AGENT_SAFETY_VIOLATION',
      });
    }
  }

  for (const strat of payload.proposedStrategies) {
    if (strat.executionStatus !== 'NOT_EXECUTED') {
      throw new AppError({
        message: 'Agent strategy executionStatus must be NOT_EXECUTED.',
        statusCode: 500,
        code: 'AGENT_SAFETY_VIOLATION',
      });
    }
  }

  for (const task of payload.proposedTasks) {
    if (task.executionStatus !== 'NOT_EXECUTED') {
      throw new AppError({
        message: 'Agent proposed task executionStatus must be NOT_EXECUTED.',
        statusCode: 500,
        code: 'AGENT_SAFETY_VIOLATION',
      });
    }
  }

  return payload;
}

export function validateConsolidatedBriefing(
  briefing: ConsolidatedBriefingResponse,
): ConsolidatedBriefingResponse {
  if (
    (briefing.mode !== 'DEMO_AI' && briefing.mode !== 'LIVE_AI') ||
    briefing.executionStatus !== 'NOT_EXECUTED' ||
    briefing.approvalRequired !== true ||
    (briefing.executionEnabled as unknown) === true
  ) {
    throw new AppError({
      message: 'Safety policy violation: consolidated briefing must remain planning-only.',
      statusCode: 500,
      code: 'AGENT_SAFETY_VIOLATION',
    });
  }

  for (const report of briefing.agentReports) {
    validateAgentResponse(report);
  }

  return briefing;
}
