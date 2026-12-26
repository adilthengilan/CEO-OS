import type { AuthenticatedContext } from '../../../types/api';
import { AppError, ForbiddenError } from '../../../utils/errors';
import { assertPermission } from '../../permissions/rbacPolicy';

/**
 * Centralized Phase 6 execution safety policy.
 * Guarantees all workflows remain planning-only DEMO artifacts with zero real-world side effects.
 */
export const WORKFLOW_EXECUTION_POLICY = {
  executionEnabled: false as const,
  mode: 'DEMO_WORKFLOW' as const,
  executionStatus: 'NOT_EXECUTED' as const,
  approvalRequired: true as const,
  forbiddenActions: [
    'send_email_or_whatsapp',
    'contact_clients_or_employees',
    'initiate_payments_or_invoices',
    'mutate_external_systems',
    'trigger_n8n_or_webhooks',
    'execute_arbitrary_code',
    'auto_assign_operational_tasks',
    'mark_real_work_completed',
    'mutate_phase3_operational_tasks',
  ] as const,
} as const;

export interface WorkflowReviewerAuthorization {
  readonly reviewerLabel: string;
  readonly authorizationPolicy: 'verified_role_policy';
}

/**
 * Asserts the core planning-only invariants on any workflow-like object.
 */
export function assertWorkflowSafetyInvariants(target: {
  readonly executionEnabled: boolean;
  readonly mode: string;
  readonly executionStatus: string;
  readonly approvalRequired: boolean;
}): void {
  if (
    target.executionEnabled !== false ||
    target.mode !== WORKFLOW_EXECUTION_POLICY.mode ||
    target.executionStatus !== WORKFLOW_EXECUTION_POLICY.executionStatus ||
    target.approvalRequired !== true
  ) {
    throw new AppError({
      message:
        'WorkflowExecutionPolicy violation: workflows must stay DEMO_WORKFLOW, executionEnabled=false, NOT_EXECUTED, approvalRequired=true.',
      statusCode: 500,
      code: 'WORKFLOW_SAFETY_VIOLATION',
    });
  }
}

/**
 * Authorizes human approval actions (approve, reject, request changes).
 * Phase 8.1: Strictly requires a verified, active identity holding `approval:decide`
 * (`owner`, `ceo`, or `department_lead`). Ignores all client-supplied demo preview headers.
 */
export function assertCanReviewWorkflow(
  authContext: AuthenticatedContext,
): WorkflowReviewerAuthorization {
  assertPermission(authContext, 'approval:decide');

  if (
    authContext.role !== 'owner' &&
    authContext.role !== 'ceo' &&
    authContext.role !== 'department_lead'
  ) {
    throw new ForbiddenError(
      `Role "${authContext.role}" is not authorized to approve or reject workflows.`,
    );
  }

  const labelIdentity = authContext.displayName || authContext.email || authContext.actorId;
  return {
    reviewerLabel: `${labelIdentity} (${authContext.role})`,
    authorizationPolicy: 'verified_role_policy',
  };
}
