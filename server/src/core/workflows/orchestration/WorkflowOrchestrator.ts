import type {
  CanonicalDivisionId,
  Department,
  DivisionAssignment,
  DivisionFilterScope,
} from '../../../../../shared/domain/models';
import type { CompanyDataRepositories } from '../../../../../shared/repositories/contracts';
import { NotFoundError, ValidationError } from '../../../utils/errors';
import { CEOBrain } from '../../ai/orchestration/CEOBrain';
import { IntelligenceRequestType } from '../../ai/types/intelligence';
import { WorkforceOrchestrator } from '../../workforce/orchestration/WorkforceOrchestrator';
import {
  validateAndAnalyzeDependencies,
  type DependencyGraphReport,
} from '../engine/TaskDependencyEngine';
import { applyWorkflowPatch, transitionWorkflowApproval, type PatchWorkflowDraftInput } from '../engine/WorkflowEngine';
import {
  buildManualWorkflowDraft,
  buildWorkflowFromTemplate,
  type CreateManualWorkflowInput,
} from '../engine/WorkflowPlanner';
import {
  calculateWorkflowAnalytics,
  calculateWorkflowProgress,
} from '../engine/WorkflowProgressCalculator';
import type { WorkflowReviewerAuthorization } from '../policies/WorkflowExecutionPolicy';
import {
  workflowTemplateRegistry,
  type WorkflowTemplate,
} from '../registry/WorkflowTemplateRegistry';
import type { WorkflowQueryContext, WorkflowRepository } from '../repositories/WorkflowRepository';
import {
  WorkflowApprovalStatus,
  WorkflowSourceType,
  WorkflowState,
  type WorkflowAnalyticsSummary,
  type WorkflowPriority,
  type WorkflowProgressReport,
  type WorkflowRecord,
} from '../types/workflow';

export interface GenerateWorkflowParams {
  readonly requestId: string;
  readonly organizationId: string;
  readonly authorizedDivisions: readonly CanonicalDivisionId[];
  readonly divisionScope: DivisionFilterScope;
  readonly sourceType: WorkflowSourceType;
  readonly templateId?: string;
  readonly agentId?: string;
  readonly prompt?: string;
  readonly titleOverride?: string;
  readonly createdBy: string;
}

/**
 * Coordinates workflow creation, template & AI-driven draft generation (reusing
 * Phase 4 CEOBrain and Phase 5 WorkforceOrchestrator), approval transitions,
 * progress reporting, dependency inspection, and analytics.
 *
 * Strictly confined to the demo WorkflowRepository — zero operational task mutations.
 */
export class WorkflowOrchestrator {
  private readonly workflowRepo: WorkflowRepository;
  private readonly ceoBrain: CEOBrain;
  private readonly workforceOrchestrator: WorkforceOrchestrator;

  constructor(deps: {
    readonly workflowRepository: WorkflowRepository;
    readonly companyRepositories: CompanyDataRepositories;
    readonly ceoBrain?: CEOBrain;
    readonly workforceOrchestrator?: WorkforceOrchestrator;
  }) {
    this.workflowRepo = deps.workflowRepository;
    this.ceoBrain = deps.ceoBrain ?? new CEOBrain({ repositories: deps.companyRepositories });
    this.workforceOrchestrator =
      deps.workforceOrchestrator ??
      new WorkforceOrchestrator({
        repositories: deps.companyRepositories,
      });
  }

  listTemplates(divisionScope?: DivisionFilterScope): readonly WorkflowTemplate[] {
    return workflowTemplateRegistry.list(divisionScope);
  }

  async listWorkflows(ctx: WorkflowQueryContext): Promise<WorkflowRecord[]> {
    return this.workflowRepo.list(ctx);
  }

  async getWorkflow(workflowId: string, ctx: WorkflowQueryContext): Promise<WorkflowRecord> {
    const found = await this.workflowRepo.getById(workflowId, ctx);
    if (!found) {
      throw new NotFoundError(`Workflow "${workflowId}" was not found in your authorized scope.`);
    }
    return found;
  }

  async createWorkflow(input: CreateManualWorkflowInput): Promise<WorkflowRecord> {
    const draft = buildManualWorkflowDraft(input);
    return this.workflowRepo.save(draft);
  }

  async generateWorkflow(params: GenerateWorkflowParams): Promise<WorkflowRecord> {
    const divisionAssignment: DivisionAssignment =
      params.divisionScope === 'all' ? 'shared' : params.divisionScope;

    if (params.sourceType === WorkflowSourceType.Template) {
      if (!params.templateId) {
        throw new ValidationError('templateId is required when sourceType is "template".', {
          field: 'templateId',
        });
      }
      const template = workflowTemplateRegistry.getById(params.templateId);
      if (!template) {
        throw new NotFoundError(`Workflow template "${params.templateId}" was not found.`);
      }
      const workflow = buildWorkflowFromTemplate({
        template,
        organizationId: params.organizationId,
        divisionId: params.divisionScope === 'all' ? template.divisionId : params.divisionScope,
        titleOverride: params.titleOverride,
        sourceType: WorkflowSourceType.Template,
        sourceReference: template.templateId,
        createdBy: params.createdBy,
      });
      return this.workflowRepo.save(workflow);
    }

    if (params.sourceType === WorkflowSourceType.ExecutiveAgent) {
      const agentId = params.agentId ?? 'ai-cfo';
      const consult = await this.workforceOrchestrator.consultAgent({
        requestId: params.requestId,
        agentId,
        prompt:
          params.prompt ??
          'Draft a prioritized set of recommended executive tasks for workflow review.',
        organizationId: params.organizationId,
        callerAuthorizedDivisions: params.authorizedDivisions,
        divisionScope: params.divisionScope,
      });

      const tasks = consult.proposedTasks.map((t, i) => ({
        taskId: `draft-${i + 1}`,
        title: t.title,
        description: t.description,
        departmentId: t.departmentKey,
        priority: (['critical', 'high', 'medium', 'low'].includes(t.priority)
          ? t.priority
          : 'medium') as WorkflowPriority,
        estimatedEffort: t.estimatedEffort || '4h',
        proposedDueDate: t.dueDateSuggestion,
        dependencies: i > 0 ? [`draft-${i}`] : [],
      }));

      const workflow = buildManualWorkflowDraft({
        organizationId: params.organizationId,
        divisionId: consult.divisionScope === 'all' ? 'shared' : consult.divisionScope,
        title: params.titleOverride?.trim() || `${consult.agentName} Action Plan (Draft)`,
        description: consult.executiveSummary,
        objective: `Structured workflow draft synthesized from ${consult.agentName} DEMO consultation.`,
        priority: 'high',
        department: tasks[0]?.departmentId ?? 'operations',
        sourceType: WorkflowSourceType.ExecutiveAgent,
        sourceReference: consult.agentId,
        createdBy: params.createdBy,
        tasks,
        successCriteria: consult.proposedStrategies[0]?.successCriteria ?? [
          'Human reviewer approves every draft task prior to execution.',
        ],
        risks: consult.risks,
        assumptions: consult.assumptions,
      });
      return this.workflowRepo.save({
        ...workflow,
        sourceAiMode: consult.mode,
        sourceAiModel: consult.model,
      });
    }

    if (
      params.sourceType === WorkflowSourceType.CeoIntelligence ||
      params.sourceType === WorkflowSourceType.ProposedStrategy ||
      params.sourceType === WorkflowSourceType.TaskPlan
    ) {
      const requestType =
        params.sourceType === WorkflowSourceType.ProposedStrategy
          ? IntelligenceRequestType.GenerateStrategy
          : IntelligenceRequestType.GenerateTaskPlan;

      const aiResponse = await this.ceoBrain.run({
        request: {
          requestId: params.requestId,
          requestType,
          prompt:
            params.prompt ??
            'Generate a structured workflow plan to close the current revenue target gap.',
          divisionScope: params.divisionScope,
        },
        organizationId: params.organizationId,
        authorizedDivisions: params.authorizedDivisions,
      });

      const tasks = aiResponse.proposedTasks.map((t, i) => ({
        taskId: `ai-task-${i + 1}`,
        title: t.title,
        description: t.description,
        departmentId: t.departmentKey,
        priority: (['critical', 'high', 'medium', 'low'].includes(t.priority)
          ? t.priority
          : 'medium') as WorkflowPriority,
        estimatedEffort: t.estimatedEffort || '4h',
        proposedDueDate: t.dueDateSuggestion,
        dependencies: i > 0 ? [`ai-task-${i}`] : [],
      }));

      const workflow = buildManualWorkflowDraft({
        organizationId: params.organizationId,
        divisionId: divisionAssignment,
        title:
          params.titleOverride?.trim() ||
          aiResponse.proposedStrategies[0]?.title ||
          'CEO Intelligence Proposed Workflow (Draft)',
        description: aiResponse.executiveSummary,
        objective:
          aiResponse.proposedStrategies[0]?.strategicObjective ??
          'Translate AI CEO recommendations into a human-reviewable workflow plan.',
        priority: 'high',
        department: 'company',
        sourceType: params.sourceType,
        sourceReference: aiResponse.requestId,
        createdBy: params.createdBy,
        tasks,
        successCriteria: aiResponse.proposedStrategies[0]?.successCriteria ?? [
          'All proposed tasks reviewed and approved by CEO before scheduling.',
        ],
        risks: aiResponse.risks,
        assumptions: aiResponse.assumptions,
      });
      const workflowWithMeta: WorkflowRecord = {
        ...workflow,
        sourceAiMode: aiResponse.mode,
        sourceAiModel: aiResponse.model,
      };
      return this.workflowRepo.save(workflowWithMeta);
    }

    // Manual CEO instruction fallback
    const workflow = buildManualWorkflowDraft({
      organizationId: params.organizationId,
      divisionId: divisionAssignment,
      title: params.titleOverride?.trim() || 'Manual CEO Workflow Draft',
      description: params.prompt?.trim() || 'Custom executive planning workflow.',
      objective: params.prompt?.trim() || 'Structured execution checklist awaiting human review.',
      priority: 'medium',
      department: 'company',
      sourceType: WorkflowSourceType.ManualCeo,
      sourceReference: params.requestId,
      createdBy: params.createdBy,
      tasks: [
        {
          taskId: 'manual-1',
          title: 'Define scope, deliverables, and review criteria',
          description: params.prompt?.trim() || 'Clarify requirements before execution.',
          departmentId: 'operations',
          priority: 'medium',
          estimatedEffort: '4h',
          dependencies: [],
        },
      ],
    });
    return this.workflowRepo.save(workflow);
  }

  async updateWorkflow(
    workflowId: string,
    patch: PatchWorkflowDraftInput,
    ctx: WorkflowQueryContext,
    actorLabel: string,
  ): Promise<WorkflowRecord> {
    const existing = await this.getWorkflow(workflowId, ctx);
    const updated = applyWorkflowPatch(existing, patch, actorLabel);
    return this.workflowRepo.save(updated);
  }

  async submitForApproval(
    workflowId: string,
    ctx: WorkflowQueryContext,
    actorLabel: string,
    comments = 'Submitted for human approval review.',
  ): Promise<WorkflowRecord> {
    const existing = await this.getWorkflow(workflowId, ctx);
    const updated = transitionWorkflowApproval({
      existing,
      targetState: WorkflowState.PendingApproval,
      targetApprovalStatus: WorkflowApprovalStatus.Pending,
      decision: 'submitted',
      requestedBy: actorLabel,
      comments,
      authorizationPolicy: 'local_preview_demo_policy',
      taskApprovalStatus: 'pending_review',
    });
    return this.workflowRepo.save(updated);
  }

  async approveWorkflow(
    workflowId: string,
    ctx: WorkflowQueryContext,
    reviewer: WorkflowReviewerAuthorization,
    comments = 'Approved planning blueprint only. Zero external actions triggered.',
  ): Promise<WorkflowRecord> {
    const existing = await this.getWorkflow(workflowId, ctx);
    const updated = transitionWorkflowApproval({
      existing,
      targetState: WorkflowState.Approved,
      targetApprovalStatus: WorkflowApprovalStatus.Approved,
      decision: 'approved',
      requestedBy: existing.createdBy,
      reviewedBy: reviewer.reviewerLabel,
      comments,
      authorizationPolicy: reviewer.authorizationPolicy,
      taskApprovalStatus: 'approved_plan',
    });
    return this.workflowRepo.save(updated);
  }

  async rejectWorkflow(
    workflowId: string,
    ctx: WorkflowQueryContext,
    reviewer: WorkflowReviewerAuthorization,
    comments = 'Rejected during human approval review.',
  ): Promise<WorkflowRecord> {
    const existing = await this.getWorkflow(workflowId, ctx);
    const updated = transitionWorkflowApproval({
      existing,
      targetState: WorkflowState.Rejected,
      targetApprovalStatus: WorkflowApprovalStatus.Rejected,
      decision: 'rejected',
      requestedBy: existing.createdBy,
      reviewedBy: reviewer.reviewerLabel,
      comments,
      authorizationPolicy: reviewer.authorizationPolicy,
      taskApprovalStatus: 'rejected',
    });
    return this.workflowRepo.save(updated);
  }

  async requestChanges(
    workflowId: string,
    ctx: WorkflowQueryContext,
    reviewer: WorkflowReviewerAuthorization,
    comments = 'Changes requested before plan approval.',
  ): Promise<WorkflowRecord> {
    const existing = await this.getWorkflow(workflowId, ctx);
    const updated = transitionWorkflowApproval({
      existing,
      targetState: WorkflowState.Draft,
      targetApprovalStatus: WorkflowApprovalStatus.ChangesRequested,
      decision: 'changes_requested',
      requestedBy: existing.createdBy,
      reviewedBy: reviewer.reviewerLabel,
      comments,
      authorizationPolicy: reviewer.authorizationPolicy,
      taskApprovalStatus: 'changes_requested',
    });
    return this.workflowRepo.save(updated);
  }

  async cancelWorkflow(
    workflowId: string,
    ctx: WorkflowQueryContext,
    actorLabel: string,
    comments = 'Cancelled in demo workflow engine.',
  ): Promise<WorkflowRecord> {
    const existing = await this.getWorkflow(workflowId, ctx);
    const updated = transitionWorkflowApproval({
      existing,
      targetState: WorkflowState.Cancelled,
      targetApprovalStatus: WorkflowApprovalStatus.Cancelled,
      decision: 'cancelled',
      requestedBy: existing.createdBy,
      reviewedBy: actorLabel,
      comments,
      authorizationPolicy: 'local_preview_demo_policy',
    });
    return this.workflowRepo.save(updated);
  }

  async getProgress(
    workflowId: string,
    ctx: WorkflowQueryContext,
  ): Promise<WorkflowProgressReport> {
    const workflow = await this.getWorkflow(workflowId, ctx);
    return calculateWorkflowProgress(workflow);
  }

  async getDependencies(
    workflowId: string,
    ctx: WorkflowQueryContext,
  ): Promise<DependencyGraphReport> {
    const workflow = await this.getWorkflow(workflowId, ctx);
    return validateAndAnalyzeDependencies(
      workflow.workflowId,
      workflow.tasks,
      workflow.dependencies,
    );
  }

  async listPendingApprovals(ctx: WorkflowQueryContext): Promise<WorkflowRecord[]> {
    return this.workflowRepo.listPendingApprovals(ctx);
  }

  async getAnalytics(ctx: WorkflowQueryContext): Promise<WorkflowAnalyticsSummary> {
    const workflows = await this.workflowRepo.list(ctx);
    return calculateWorkflowAnalytics(
      workflows,
      ctx.organizationId,
      ctx.divisionScope ?? 'all',
    );
  }
}
