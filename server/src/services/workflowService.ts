import { backendConfig } from '../config/env';
import { auditService } from '../core/audit/auditService';
import { assertDivisionAccess, assertPermission } from '../core/permissions/rbacPolicy';
import type { CreateManualWorkflowInput } from '../core/workflows/engine/WorkflowPlanner';
import type { PatchWorkflowDraftInput } from '../core/workflows/engine/WorkflowEngine';
import {
  WorkflowOrchestrator,
  type GenerateWorkflowParams,
} from '../core/workflows/orchestration/WorkflowOrchestrator';
import { assertCanReviewWorkflow } from '../core/workflows/policies/WorkflowExecutionPolicy';
import {
  createDemoWorkflowSeed,
  InMemoryDemoWorkflowRepository,
  type WorkflowQueryContext,
} from '../core/workflows/repositories/WorkflowRepository';
import {
  WorkflowSourceType,
  WorkflowState,
  type WorkflowRecord,
} from '../core/workflows/types/workflow';
import { GroqClientError } from '../core/ai/providers/GroqClient';
import type { AuthenticatedContext, DivisionScope } from '../types/api';
import { companyDataService } from './companyDataService';

const workflowRepository = new InMemoryDemoWorkflowRepository(
  createDemoWorkflowSeed(backendConfig.organizationId),
);

const orchestrator = new WorkflowOrchestrator({
  workflowRepository,
  companyRepositories: companyDataService.repositories,
});

function buildCtx(
  authContext: AuthenticatedContext,
  divisionScope: DivisionScope,
  status?: WorkflowState,
): WorkflowQueryContext {
  assertPermission(authContext, 'workspace:read');
  assertDivisionAccess(authContext, divisionScope);
  return {
    organizationId: authContext.organizationId,
    authorizedDivisions: authContext.allowedDivisions,
    divisionScope,
    status,
  };
}

function summarizeWorkflowState(wf: WorkflowRecord): string {
  return `status=${wf.status}, approval=${wf.approvalStatus}, tasks=${wf.tasks.length}, execution=${wf.executionStatus}`;
}

function recordAudit(
  requestId: string,
  authContext: AuthenticatedContext,
  divisionScope: DivisionScope,
  action: string,
  wf: WorkflowRecord,
  options: {
    previousStateSummary?: string;
    actorType?: 'human' | 'AI' | 'system';
    source?: 'workflow' | 'AI';
  } = {},
): void {
  // Metadata only — never log raw prompts, approval comments, or PII.
  auditService.record({
    requestId,
    correlationId: requestId,
    organizationId: authContext.organizationId,
    divisionScope,
    actorId: authContext.actorId,
    actorRole: authContext.role,
    actorType: options.actorType ?? 'human',
    action,
    resourceType: 'workflow',
    resourceId: wf.workflowId,
    previousStateSummary: options.previousStateSummary,
    newStateSummary: summarizeWorkflowState(wf),
    outcome: 'success',
    source: options.source ?? 'workflow',
    metadata: {
      workflowId: wf.workflowId,
      status: wf.status,
      approvalStatus: wf.approvalStatus,
      sourceType: wf.sourceType,
      taskCount: wf.tasks.length,
      mode: wf.mode,
      executionEnabled: wf.executionEnabled,
      executionStatus: wf.executionStatus,
    },
  });
}

export function listWorkflowTemplates(
  authContext: AuthenticatedContext,
  divisionScope: DivisionScope,
) {
  assertPermission(authContext, 'workspace:read');
  return orchestrator.listTemplates(divisionScope);
}

export async function listWorkflows(
  authContext: AuthenticatedContext,
  divisionScope: DivisionScope,
  status?: WorkflowState,
) {
  const ctx = buildCtx(authContext, divisionScope, status);
  return orchestrator.listWorkflows(ctx);
}

export async function getWorkflowAnalytics(
  authContext: AuthenticatedContext,
  divisionScope: DivisionScope,
) {
  const ctx = buildCtx(authContext, divisionScope);
  return orchestrator.getAnalytics(ctx);
}

export async function listPendingWorkflowApprovals(
  authContext: AuthenticatedContext,
  divisionScope: DivisionScope,
) {
  const ctx = buildCtx(authContext, divisionScope);
  return orchestrator.listPendingApprovals(ctx);
}

export async function getWorkflowDetail(
  authContext: AuthenticatedContext,
  workflowId: string,
  divisionScope: DivisionScope,
) {
  const ctx = buildCtx(authContext, divisionScope);
  return orchestrator.getWorkflow(workflowId, ctx);
}

export async function getWorkflowProgress(
  authContext: AuthenticatedContext,
  workflowId: string,
  divisionScope: DivisionScope,
) {
  const ctx = buildCtx(authContext, divisionScope);
  return orchestrator.getProgress(workflowId, ctx);
}

export async function getWorkflowDependencies(
  authContext: AuthenticatedContext,
  workflowId: string,
  divisionScope: DivisionScope,
) {
  const ctx = buildCtx(authContext, divisionScope);
  return orchestrator.getDependencies(workflowId, ctx);
}

export async function createWorkflowDraft(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  input: Omit<CreateManualWorkflowInput, 'organizationId' | 'createdBy'>;
}) {
  assertPermission(params.authContext, 'strategy:mutate');
  const scope: DivisionScope =
    params.input.divisionId === 'shared' ? 'all' : params.input.divisionId;
  assertDivisionAccess(params.authContext, scope);

  const created = await orchestrator.createWorkflow({
    ...params.input,
    organizationId: params.authContext.organizationId,
    createdBy: `${params.authContext.actorId} (${params.authContext.authMode})`,
  });
  recordAudit(params.requestId, params.authContext, scope, 'workflow.created', created);
  return created;
}

export async function generateWorkflowDraft(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  input: Omit<GenerateWorkflowParams, 'requestId' | 'organizationId' | 'authorizedDivisions' | 'createdBy'>;
}) {
  assertPermission(params.authContext, 'intelligence:request');
  assertPermission(params.authContext, 'strategy:mutate');
  assertDivisionAccess(params.authContext, params.input.divisionScope);

  const isAiAssisted =
    params.input.sourceType === WorkflowSourceType.CeoIntelligence ||
    params.input.sourceType === WorkflowSourceType.ExecutiveAgent ||
    params.input.sourceType === WorkflowSourceType.ProposedStrategy ||
    params.input.sourceType === WorkflowSourceType.TaskPlan;

  let created: WorkflowRecord;
  try {
    created = await orchestrator.generateWorkflow({
      ...params.input,
      requestId: params.requestId,
      organizationId: params.authContext.organizationId,
      authorizedDivisions: params.authContext.allowedDivisions,
      createdBy: `${params.authContext.actorId} (${params.authContext.authMode})`,
    });
  } catch (err) {
    if (isAiAssisted) {
      auditService.recordBestEffort({
        organizationId: params.authContext.organizationId,
        divisionScope: params.input.divisionScope,
        actorId: params.authContext.actorId,
        actorRole: params.authContext.role,
        actorType: 'AI',
        action:
          err instanceof GroqClientError && err.category === 'rate_limited'
            ? 'ai.provider_rate_limited'
            : 'ai.workflow_proposal_failed',
        resourceType: 'workflow',
        outcome: 'failed',
        reason: err instanceof Error ? err.message : 'AI workflow generation failed.',
        requestId: params.requestId,
        correlationId: params.requestId,
        source: 'AI',
        metadata: { sourceType: params.input.sourceType },
      });
    }
    throw err;
  }

  recordAudit(
    params.requestId,
    params.authContext,
    params.input.divisionScope,
    isAiAssisted ? 'ai.workflow_proposal_generated' : 'workflow.generated_draft',
    created,
    {
      actorType: isAiAssisted ? 'AI' : 'human',
      source: isAiAssisted ? 'AI' : 'workflow',
    },
  );
  return created;
}

export async function updateWorkflowDraft(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  workflowId: string;
  divisionScope: DivisionScope;
  patch: PatchWorkflowDraftInput;
}) {
  assertPermission(params.authContext, 'strategy:mutate');
  const ctx = buildCtx(params.authContext, params.divisionScope);
  const before = await orchestrator.getWorkflow(params.workflowId, ctx);
  const updated = await orchestrator.updateWorkflow(
    params.workflowId,
    params.patch,
    ctx,
    `${params.authContext.actorId} (${params.authContext.authMode})`,
  );
  const action =
    updated.status === WorkflowState.Completed && before.status !== WorkflowState.Completed
      ? 'workflow.completed'
      : 'workflow.updated';
  recordAudit(params.requestId, params.authContext, params.divisionScope, action, updated, {
    previousStateSummary: summarizeWorkflowState(before),
  });
  return updated;
}

export async function submitWorkflowForApproval(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  workflowId: string;
  divisionScope: DivisionScope;
  comments?: string;
}) {
  assertPermission(params.authContext, 'strategy:mutate');
  const ctx = buildCtx(params.authContext, params.divisionScope);
  const before = await orchestrator.getWorkflow(params.workflowId, ctx);
  const updated = await orchestrator.submitForApproval(
    params.workflowId,
    ctx,
    `${params.authContext.actorId} (${params.authContext.authMode})`,
    params.comments,
  );
  recordAudit(
    params.requestId,
    params.authContext,
    params.divisionScope,
    'workflow.submitted',
    updated,
    { previousStateSummary: summarizeWorkflowState(before) },
  );
  return updated;
}

export async function approveWorkflowPlan(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  workflowId: string;
  divisionScope: DivisionScope;
  comments?: string;
}) {
  const reviewer = assertCanReviewWorkflow(params.authContext);
  const ctx = buildCtx(params.authContext, params.divisionScope);
  const before = await orchestrator.getWorkflow(params.workflowId, ctx);
  const updated = await orchestrator.approveWorkflow(
    params.workflowId,
    ctx,
    reviewer,
    params.comments,
  );
  recordAudit(
    params.requestId,
    params.authContext,
    params.divisionScope,
    'workflow.approved',
    updated,
    { previousStateSummary: summarizeWorkflowState(before) },
  );
  return updated;
}

export async function rejectWorkflowPlan(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  workflowId: string;
  divisionScope: DivisionScope;
  comments?: string;
}) {
  const reviewer = assertCanReviewWorkflow(params.authContext);
  const ctx = buildCtx(params.authContext, params.divisionScope);
  const before = await orchestrator.getWorkflow(params.workflowId, ctx);
  const updated = await orchestrator.rejectWorkflow(
    params.workflowId,
    ctx,
    reviewer,
    params.comments,
  );
  recordAudit(
    params.requestId,
    params.authContext,
    params.divisionScope,
    'workflow.rejected',
    updated,
    { previousStateSummary: summarizeWorkflowState(before) },
  );
  return updated;
}

export async function requestWorkflowChanges(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  workflowId: string;
  divisionScope: DivisionScope;
  comments?: string;
}) {
  const reviewer = assertCanReviewWorkflow(params.authContext);
  const ctx = buildCtx(params.authContext, params.divisionScope);
  const before = await orchestrator.getWorkflow(params.workflowId, ctx);
  const updated = await orchestrator.requestChanges(
    params.workflowId,
    ctx,
    reviewer,
    params.comments,
  );
  recordAudit(
    params.requestId,
    params.authContext,
    params.divisionScope,
    'workflow.changes_requested',
    updated,
    { previousStateSummary: summarizeWorkflowState(before) },
  );
  return updated;
}

export async function cancelWorkflowPlan(params: {
  requestId: string;
  authContext: AuthenticatedContext;
  workflowId: string;
  divisionScope: DivisionScope;
  comments?: string;
}) {
  assertPermission(params.authContext, 'strategy:mutate');
  const ctx = buildCtx(params.authContext, params.divisionScope);
  const before = await orchestrator.getWorkflow(params.workflowId, ctx);
  const updated = await orchestrator.cancelWorkflow(
    params.workflowId,
    ctx,
    `${params.authContext.actorId} (${params.authContext.authMode})`,
    params.comments,
  );
  recordAudit(
    params.requestId,
    params.authContext,
    params.divisionScope,
    'workflow.cancelled',
    updated,
    { previousStateSummary: summarizeWorkflowState(before) },
  );
  return updated;
}
