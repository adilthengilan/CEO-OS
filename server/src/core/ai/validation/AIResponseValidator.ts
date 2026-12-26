import { AppError } from '../../../utils/errors';
import {
  IntelligenceRequestType,
  type IntelligenceResponsePayload,
} from '../types/intelligence';

const ALLOWED_REQUEST_TYPES = new Set<string>(Object.values(IntelligenceRequestType));

function assertSafeIntegerFils(value: unknown, field: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new AppError({
      message: `AI response failed schema validation: "${field}" must be a safe integer fils value.`,
      statusCode: 500,
      code: 'AI_RESPONSE_VALIDATION_ERROR',
    });
  }
}

/**
 * Validates every outgoing AI response before returning it to clients.
 * Guarantees planning-only safety flags cannot be overwritten by a future provider.
 */
export function validateIntelligenceResponse(
  payload: IntelligenceResponsePayload,
): IntelligenceResponsePayload {
  if (!payload || typeof payload !== 'object') {
    throw new AppError({
      message: 'AI provider returned an invalid payload object.',
      statusCode: 500,
      code: 'AI_RESPONSE_VALIDATION_ERROR',
    });
  }

  if (payload.mode !== 'DEMO_AI' && payload.mode !== 'LIVE_AI') {
    throw new AppError({
      message: 'Invalid AI response mode. Expected DEMO_AI or LIVE_AI.',
      statusCode: 500,
      code: 'AI_SAFETY_VIOLATION',
    });
  }

  if (
    payload.executionStatus !== 'NOT_EXECUTED' ||
    payload.approvalRequired !== true ||
    (payload.executionEnabled as unknown) === true
  ) {
    throw new AppError({
      message: 'Safety policy violation: AI output must remain NOT_EXECUTED, executionEnabled=false, and require approval.',
      statusCode: 500,
      code: 'AI_SAFETY_VIOLATION',
    });
  }

  if (!ALLOWED_REQUEST_TYPES.has(payload.requestType)) {
    throw new AppError({
      message: 'Invalid requestType in AI response.',
      statusCode: 500,
      code: 'AI_RESPONSE_VALIDATION_ERROR',
    });
  }

  if (
    typeof payload.requestId !== 'string' ||
    typeof payload.provider !== 'string' ||
    typeof payload.organizationId !== 'string' ||
    typeof payload.executiveSummary !== 'string' ||
    payload.executiveSummary.trim().length === 0
  ) {
    throw new AppError({
      message: 'AI response missing required summary or tracking fields.',
      statusCode: 500,
      code: 'AI_RESPONSE_VALIDATION_ERROR',
    });
  }

  assertSafeIntegerFils(payload.revenueGap.annualTargetFils, 'revenueGap.annualTargetFils');
  assertSafeIntegerFils(payload.revenueGap.monthlyTargetFils, 'revenueGap.monthlyTargetFils');
  assertSafeIntegerFils(payload.revenueGap.currentBookedFils, 'revenueGap.currentBookedFils');
  assertSafeIntegerFils(payload.revenueGap.currentInvoicedFils, 'revenueGap.currentInvoicedFils');
  assertSafeIntegerFils(payload.revenueGap.currentCollectedFils, 'revenueGap.currentCollectedFils');
  assertSafeIntegerFils(payload.revenueGap.currentRecognizedFils, 'revenueGap.currentRecognizedFils');

  if (
    !Array.isArray(payload.findings) ||
    !Array.isArray(payload.recommendations) ||
    !Array.isArray(payload.proposedStrategies) ||
    !Array.isArray(payload.proposedTasks) ||
    !Array.isArray(payload.evidence) ||
    !Array.isArray(payload.assumptions) ||
    !Array.isArray(payload.risks)
  ) {
    throw new AppError({
      message: 'AI response arrays failed schema validation.',
      statusCode: 500,
      code: 'AI_RESPONSE_VALIDATION_ERROR',
    });
  }

  for (const rec of payload.recommendations) {
    if (rec.executionStatus !== 'NOT_EXECUTED') {
      throw new AppError({
        message: 'Recommendation executionStatus must be NOT_EXECUTED.',
        statusCode: 500,
        code: 'AI_SAFETY_VIOLATION',
      });
    }
  }

  for (const strategy of payload.proposedStrategies) {
    if (strategy.executionStatus !== 'NOT_EXECUTED') {
      throw new AppError({
        message: 'Proposed strategy executionStatus must be NOT_EXECUTED.',
        statusCode: 500,
        code: 'AI_SAFETY_VIOLATION',
      });
    }
  }

  for (const task of payload.proposedTasks) {
    if (task.executionStatus !== 'NOT_EXECUTED') {
      throw new AppError({
        message: 'Proposed task executionStatus must be NOT_EXECUTED.',
        statusCode: 500,
        code: 'AI_SAFETY_VIOLATION',
      });
    }
  }

  return payload;
}
