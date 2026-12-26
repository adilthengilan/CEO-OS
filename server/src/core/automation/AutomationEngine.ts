import crypto from 'node:crypto';
import type { AuthenticatedContext } from '../../types/api';
import { ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors';
import { redactCredentialFields } from '../integrations/IntegrationCredentialProvider';
import type { IntegrationExecutionService } from '../integrations/IntegrationExecutionService';
import { assertDivisionAccess, assertPermission } from '../permissions/rbacPolicy';
import type { AutomationQueryContext, AutomationRepository } from './AutomationRepository';
import type { AutomationScheduler } from './AutomationScheduler';
import { AutomationValidator, resolveDefaultTargetForAction } from './AutomationValidator';
import type {
  AutomationCondition,
  AutomationDefinition,
  AutomationExecution,
  AutomationExecutionProposal,
  AutomationLifecycleState,
  CreateAutomationInput,
  UpdateAutomationInput,
} from './types';

function evaluateCondition(
  condition: AutomationCondition,
  context: Record<string, unknown>,
): { matched: boolean; detail: string } {
  const actual = context[condition.field];
  const expected = condition.value;

  if (actual === undefined || actual === null) {
    return {
      matched: false,
      detail: `Field "${condition.field}" was not supplied in dry-run context.`,
    };
  }

  switch (condition.operator) {
    case 'equals':
      return {
        matched: String(actual) === String(expected),
        detail: `${String(actual)} == ${String(expected)}`,
      };
    case 'not_equals':
      return {
        matched: String(actual) !== String(expected),
        detail: `${String(actual)} != ${String(expected)}`,
      };
    case 'in': {
      const list = Array.isArray(expected) ? expected.map(String) : [String(expected)];
      return {
        matched: list.includes(String(actual)),
        detail: `${String(actual)} in [${list.join(', ')}]`,
      };
    }
    case 'gt':
      return {
        matched: Number(actual) > Number(expected),
        detail: `${Number(actual)} > ${Number(expected)}`,
      };
    case 'gte':
      return {
        matched: Number(actual) >= Number(expected),
        detail: `${Number(actual)} >= ${Number(expected)}`,
      };
    case 'lt':
      return {
        matched: Number(actual) < Number(expected),
        detail: `${Number(actual)} < ${Number(expected)}`,
      };
    case 'lte':
      return {
        matched: Number(actual) <= Number(expected),
        detail: `${Number(actual)} <= ${Number(expected)}`,
      };
  }
}

export function evaluateConditions(
  conditions: readonly AutomationCondition[],
  context: Record<string, unknown>,
): {
  allMatched: boolean;
  results: AutomationExecution['conditionResults'];
} {
  if (conditions.length === 0) {
    return { allMatched: true, results: [] };
  }
  const results = conditions.map((condition) => {
    const outcome = evaluateCondition(condition, context);
    return {
      field: condition.field,
      operator: condition.operator,
      matched: outcome.matched,
      detail: outcome.detail,
    };
  });
  return {
    allMatched: results.every((r) => r.matched),
    results,
  };
}

/**
 * Controlled Automation Engine enforcing:
 * - Lifecycle state transitions (DRAFT -> PENDING_APPROVAL -> APPROVED -> ACTIVE, PAUSED, DISABLED, FAILED)
 * - Mandatory human approval (AI actors explicitly blocked from self-approval)
 * - Strictly DRY_RUN / SIMULATED execution via IntegrationExecutionService
 * - Zero autonomous external mutations
 */
export class AutomationEngine {
  private readonly repository: AutomationRepository;
  private readonly validator: AutomationValidator;
  private readonly scheduler: AutomationScheduler;
  private readonly integrationExecution: IntegrationExecutionService;

  constructor(deps: {
    readonly repository: AutomationRepository;
    readonly validator: AutomationValidator;
    readonly scheduler: AutomationScheduler;
    readonly integrationExecution: IntegrationExecutionService;
  }) {
    this.repository = deps.repository;
    this.validator = deps.validator;
    this.scheduler = deps.scheduler;
    this.integrationExecution = deps.integrationExecution;
  }

  private toQueryCtx(auth: AuthenticatedContext, requestedScope?: AutomationDefinition['divisionScope']): AutomationQueryContext {
    return {
      organizationId: auth.organizationId,
      authorizedDivisions: auth.allowedDivisions,
      divisionScope: requestedScope ?? 'all',
    };
  }

  list(auth: AuthenticatedContext, requestedScope?: AutomationDefinition['divisionScope']): AutomationDefinition[] {
    assertPermission(auth, 'workspace:read');
    if (requestedScope) {
      assertDivisionAccess(auth, requestedScope);
    }
    return this.repository.list(this.toQueryCtx(auth, requestedScope));
  }

  getById(auth: AuthenticatedContext, automationId: string): AutomationDefinition {
    assertPermission(auth, 'workspace:read');
    const found = this.repository.getById(automationId, this.toQueryCtx(auth));
    if (!found) {
      throw new NotFoundError(`Automation "${automationId}" was not found in your authorized scope.`);
    }
    return found;
  }

  create(auth: AuthenticatedContext, rawInput: unknown): AutomationDefinition {
    assertPermission(auth, 'strategy:mutate');
    const input: CreateAutomationInput = this.validator.validateCreate(rawInput);
    assertDivisionAccess(auth, input.divisionScope);

    const now = new Date().toISOString();
    const def: AutomationDefinition = {
      automationId: `auto-${crypto.randomUUID().slice(0, 12)}`,
      organizationId: auth.organizationId,
      divisionScope: input.divisionScope,
      responsibleDivision: input.responsibleDivision,
      department: input.department,
      name: input.name,
      description: input.description,
      ownerId: auth.actorId,
      ownerName: input.ownerName,
      createdBy: auth.displayName ?? auth.actorId,
      state: 'DRAFT',
      trigger: input.trigger,
      conditions: input.conditions,
      actions: input.actions.map((a) => ({
        ...a,
        requiresHumanApproval: true as const,
      })),
      approvalRequirement: {
        required: true,
        requiredRoles: ['owner', 'ceo', 'department_lead'],
        allowAiSelfApproval: false,
        externalActionsRequirePerRunApproval: true,
      },
      approvalHistory: [],
      failurePolicy: {
        onFailure: input.failurePolicy?.onFailure ?? 'halt_and_record',
        maxRetries: 0,
        notifyOwner: input.failurePolicy?.notifyOwner ?? true,
      },
      liveExecutionEnabled: false,
      autonomousExecutionEnabled: false,
      isSeedBlueprint: false,
      createdAt: now,
      updatedAt: now,
    };

    const saved = this.repository.save(def);
    this.scheduler.register(saved);
    return saved;
  }

  update(auth: AuthenticatedContext, automationId: string, rawPatch: unknown): AutomationDefinition {
    assertPermission(auth, 'strategy:mutate');
    const existing = this.getById(auth, automationId);
    if (existing.state === 'DISABLED') {
      throw new ValidationError('Disabled automations cannot be edited.');
    }

    const patch: UpdateAutomationInput = this.validator.validateUpdate(rawPatch);
    const structuralChange = Boolean(patch.trigger || patch.conditions || patch.actions);
    const nextState: AutomationLifecycleState =
      structuralChange && (existing.state === 'APPROVED' || existing.state === 'ACTIVE')
        ? 'DRAFT'
        : existing.state;

    const updated: AutomationDefinition = {
      ...existing,
      name: patch.name ?? existing.name,
      description: patch.description ?? existing.description,
      department: patch.department ?? existing.department,
      ownerName: patch.ownerName ?? existing.ownerName,
      trigger: patch.trigger ?? existing.trigger,
      conditions: patch.conditions ?? existing.conditions,
      actions: patch.actions
        ? patch.actions.map((a) => ({ ...a, requiresHumanApproval: true as const }))
        : existing.actions,
      state: nextState,
      updatedAt: new Date().toISOString(),
    };

    const saved = this.repository.save(updated);
    this.scheduler.register(saved);
    return saved;
  }

  submitForApproval(
    auth: AuthenticatedContext,
    automationId: string,
    comment = 'Submitted for mandatory human governance review.',
  ): AutomationDefinition {
    assertPermission(auth, 'strategy:mutate');
    const existing = this.getById(auth, automationId);
    if (existing.state !== 'DRAFT' && existing.state !== 'PAUSED' && existing.state !== 'FAILED') {
      throw new ValidationError(`Cannot submit automation from state "${existing.state}".`);
    }

    const now = new Date().toISOString();
    return this.repository.save({
      ...existing,
      state: 'PENDING_APPROVAL',
      approvalHistory: [
        ...existing.approvalHistory,
        {
          decision: 'submitted',
          actorId: auth.actorId,
          actorRole: auth.role,
          actorType: 'human',
          comment: comment.slice(0, 240),
          decidedAt: now,
        },
      ],
      updatedAt: now,
    });
  }

  approve(
    auth: AuthenticatedContext,
    automationId: string,
    options?: {
      comment?: string;
      activate?: boolean;
      actorType?: 'human' | 'AI';
    },
  ): AutomationDefinition {
    if (options?.actorType === 'AI') {
      throw new ForbiddenError('AI agents are strictly forbidden from approving automations.');
    }
    assertPermission(auth, 'approval:decide');
    const existing = this.getById(auth, automationId);
    assertDivisionAccess(auth, existing.divisionScope);

    if (existing.state !== 'PENDING_APPROVAL' && existing.state !== 'DRAFT') {
      throw new ValidationError(`Cannot approve automation from state "${existing.state}".`);
    }

    const now = new Date().toISOString();
    const nextState: AutomationLifecycleState = options?.activate ? 'ACTIVE' : 'APPROVED';
    const history = [
      ...existing.approvalHistory,
      {
        decision: 'approved' as const,
        actorId: auth.actorId,
        actorRole: auth.role,
        actorType: 'human' as const,
        comment: (
          options?.comment ??
          'Approved definition only. Live external execution remains disabled (DRY_RUN only).'
        ).slice(0, 240),
        decidedAt: now,
      },
    ];
    if (options?.activate) {
      history.push({
        decision: 'activated' as const,
        actorId: auth.actorId,
        actorRole: auth.role,
        actorType: 'human' as const,
        comment: 'Activated in SIMULATED / DRY_RUN governance mode.',
        decidedAt: now,
      });
    }

    return this.repository.save({
      ...existing,
      state: nextState,
      approvalHistory: history,
      updatedAt: now,
    });
  }

  pause(
    auth: AuthenticatedContext,
    automationId: string,
    comment = 'Paused by authorized reviewer.',
  ): AutomationDefinition {
    assertPermission(auth, 'strategy:mutate');
    const existing = this.getById(auth, automationId);
    if (existing.state === 'DISABLED') {
      throw new ValidationError('Disabled automations cannot be paused.');
    }

    const now = new Date().toISOString();
    const saved = this.repository.save({
      ...existing,
      state: 'PAUSED',
      approvalHistory: [
        ...existing.approvalHistory,
        {
          decision: 'paused',
          actorId: auth.actorId,
          actorRole: auth.role,
          actorType: 'human',
          comment: comment.slice(0, 240),
          decidedAt: now,
        },
      ],
      updatedAt: now,
    });
    this.scheduler.unregister(saved.automationId);
    return saved;
  }

  disable(
    auth: AuthenticatedContext,
    automationId: string,
    comment = 'Disabled by authorized reviewer.',
  ): AutomationDefinition {
    assertPermission(auth, 'approval:decide');
    const existing = this.getById(auth, automationId);
    const now = new Date().toISOString();
    const saved = this.repository.save({
      ...existing,
      state: 'DISABLED',
      approvalHistory: [
        ...existing.approvalHistory,
        {
          decision: 'disabled',
          actorId: auth.actorId,
          actorRole: auth.role,
          actorType: 'human',
          comment: comment.slice(0, 240),
          decidedAt: now,
        },
      ],
      updatedAt: now,
    });
    this.scheduler.unregister(saved.automationId);
    return saved;
  }

  async runDryRun(params: {
    auth: AuthenticatedContext;
    automationId: string;
    requestId: string;
    triggerContext?: Record<string, unknown>;
    humanApprovedForRun?: boolean;
  }): Promise<AutomationExecution> {
    assertPermission(params.auth, 'workspace:read');
    const def = this.getById(params.auth, params.automationId);
    assertDivisionAccess(params.auth, def.divisionScope);

    if (def.state === 'DISABLED') {
      throw new ValidationError('Disabled automations cannot run dry-run simulations.');
    }

    const effectiveContext: Record<string, unknown> = {
      division: def.responsibleDivision === 'shared' ? 'adziink' : def.responsibleDivision,
      department: def.department,
      user_role: params.auth.role,
      workflow_state: def.state,
      ...(params.triggerContext ?? {}),
    };

    const evaluation = evaluateConditions(def.conditions, effectiveContext);
    const proposals: AutomationExecutionProposal[] = [];
    const now = new Date().toISOString();
    const canSimulateExternal =
      Boolean(params.humanApprovedForRun) &&
      (params.auth.role === 'owner' ||
        params.auth.role === 'ceo' ||
        params.auth.role === 'department_lead');

    let status: AutomationExecution['status'] = evaluation.allMatched
      ? 'SIMULATED'
      : 'SKIPPED_CONDITIONS';
    let errorSummary: string | undefined;

    if (evaluation.allMatched) {
      for (const action of def.actions) {
        const defaults = resolveDefaultTargetForAction(action.type);
        const targetProviderId = action.targetProviderId ?? defaults.providerId;
        const sanitizedPayload = redactCredentialFields({
          ...action.payloadTemplate,
          ...effectiveContext,
        });

        if (targetProviderId === 'internal-tasks' || targetProviderId === 'internal-ai') {
          proposals.push({
            proposalId: `prop-${crypto.randomUUID().slice(0, 8)}`,
            actionId: action.actionId,
            actionType: action.type,
            title: action.title,
            targetProviderId,
            targetOperation: action.type,
            sanitizedPayload,
            approvalRequired: true,
            approvedByHuman: canSimulateExternal,
            executionMode: 'DRY_RUN',
            simulationStatus: 'SIMULATED',
            simulatedResponse: {
              status: 'SIMULATED',
              note:
                targetProviderId === 'internal-tasks'
                  ? 'Internal task proposal prepared. Operational task list unchanged.'
                  : 'AI analysis proposal staged. Zero autonomous actions triggered.',
              mutated: false,
            },
            summary: `DRY_RUN proposal staged for ${action.title} (SIMULATED).`,
          });
          continue;
        }

        const operation = (action.targetOperation ?? defaults.operation) as
          | import('../integrations/types').IntegrationOperation
          | undefined;
        if (!operation) {
          proposals.push({
            proposalId: `prop-${crypto.randomUUID().slice(0, 8)}`,
            actionId: action.actionId,
            actionType: action.type,
            title: action.title,
            targetProviderId,
            targetOperation: 'unspecified',
            sanitizedPayload,
            approvalRequired: true,
            approvedByHuman: false,
            executionMode: 'DRY_RUN',
            simulationStatus: 'SKIPPED',
            simulatedResponse: {
              status: 'DRY_RUN',
              note: 'No external operation mapped; staged as proposal only.',
            },
            summary: `DRY_RUN proposal staged for ${action.title}.`,
          });
          continue;
        }

        if (!canSimulateExternal) {
          proposals.push({
            proposalId: `prop-${crypto.randomUUID().slice(0, 8)}`,
            actionId: action.actionId,
            actionType: action.type,
            title: action.title,
            targetProviderId,
            targetOperation: operation,
            sanitizedPayload,
            approvalRequired: true,
            approvedByHuman: false,
            executionMode: 'DRY_RUN',
            simulationStatus: 'SIMULATED',
            simulatedResponse: {
              status: 'APPROVAL_REQUIRED',
              executionMode: 'DRY_RUN',
              realNetworkCallExecuted: false,
              note: 'Execution proposal generated. Authorized human approval required before adapter simulation.',
            },
            summary: `Proposal created for ${targetProviderId}:${operation} (APPROVAL_REQUIRED · DRY_RUN).`,
          });
          continue;
        }

        try {
          const result = await this.integrationExecution.executeDryRun({
            requestId: params.requestId,
            organizationId: def.organizationId,
            divisionScope: def.divisionScope,
            providerId: targetProviderId,
            operation,
            actorId: params.auth.actorId,
            actorRole: params.auth.role,
            approvedByHuman: true,
            payload: sanitizedPayload,
            dryRun: true,
            idempotencyKey: `auto-${def.automationId}-${action.actionId}-${params.requestId}`,
          });

          proposals.push({
            proposalId: `prop-${crypto.randomUUID().slice(0, 8)}`,
            actionId: action.actionId,
            actionType: action.type,
            title: action.title,
            targetProviderId,
            targetOperation: operation,
            sanitizedPayload: result.sanitizedPayload,
            approvalRequired: true,
            approvedByHuman: true,
            executionMode: 'DRY_RUN',
            simulationStatus: 'SIMULATED',
            simulatedResponse: result.simulatedResponse,
            summary: result.summary,
          });
        } catch (err) {
          status = 'FAILED';
          errorSummary = err instanceof Error ? err.message : 'Dry-run adapter failure.';
          proposals.push({
            proposalId: `prop-${crypto.randomUUID().slice(0, 8)}`,
            actionId: action.actionId,
            actionType: action.type,
            title: action.title,
            targetProviderId,
            targetOperation: operation,
            sanitizedPayload,
            approvalRequired: true,
            approvedByHuman: canSimulateExternal,
            executionMode: 'DRY_RUN',
            simulationStatus: 'FAILED',
            simulatedResponse: {
              status: 'FAILED',
              note: errorSummary,
            },
            summary: errorSummary,
          });
          if (def.failurePolicy.onFailure === 'halt_and_record') {
            break;
          }
        }
      }
    }

    const execution: AutomationExecution = {
      executionId: `aexec-${crypto.randomUUID().slice(0, 12)}`,
      automationId: def.automationId,
      organizationId: def.organizationId,
      divisionScope: def.divisionScope,
      triggerType: def.trigger.type,
      triggeredBy: params.auth.actorId,
      triggeredByRole: params.auth.role,
      requestId: params.requestId,
      mode: 'DRY_RUN',
      status,
      conditionsMatched: evaluation.allMatched,
      conditionResults: evaluation.results,
      proposals,
      realExternalActionsExecuted: 0,
      errorSummary,
      executedAt: now,
    };

    this.repository.appendExecution(execution);
    this.repository.save({
      ...def,
      lastRunAt: now,
      lastRunStatus: status,
      updatedAt: now,
    });

    return execution;
  }

  getHistory(
    auth: AuthenticatedContext,
    automationId: string,
    limit = 25,
  ): AutomationExecution[] {
    assertPermission(auth, 'workspace:read');
    return this.repository.listExecutions(automationId, this.toQueryCtx(auth), limit);
  }
}
