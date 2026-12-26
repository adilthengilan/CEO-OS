import type { DivisionId, DivisionScope, UserRole } from '../../types/api';
import type { IntegrationOperation } from '../integrations/types';

export type AutomationLifecycleState =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'FAILED'
  | 'DISABLED';

export type AutomationTriggerType =
  | 'manual'
  | 'task_status_changed'
  | 'workflow_approved'
  | 'new_lead_created'
  | 'deal_stage_changed'
  | 'scheduled'
  | 'kpi_threshold_reached';

export type AutomationConditionField =
  | 'division'
  | 'department'
  | 'user_role'
  | 'task_status'
  | 'deal_value'
  | 'workflow_state'
  | 'kpi_threshold';

export type AutomationConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'in'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte';

export type AutomationActionType =
  | 'create_internal_task_proposal'
  | 'generate_ai_analysis'
  | 'prepare_email_draft'
  | 'prepare_whatsapp_draft'
  | 'prepare_calendar_event_draft'
  | 'prepare_invoice_draft'
  | 'prepare_webhook_execution_request';

export interface AutomationTrigger {
  readonly type: AutomationTriggerType;
  readonly description: string;
  readonly scheduleExpression?: string;
  readonly eventFilter?: Readonly<Record<string, string | number | boolean>>;
}

export interface AutomationCondition {
  readonly field: AutomationConditionField;
  readonly operator: AutomationConditionOperator;
  readonly value: string | number | boolean | readonly string[];
}

export interface AutomationAction {
  readonly actionId: string;
  readonly type: AutomationActionType;
  readonly title: string;
  readonly targetProviderId?: string;
  readonly targetOperation?: IntegrationOperation;
  readonly requiresHumanApproval: true;
  readonly payloadTemplate: Readonly<Record<string, string | number | boolean>>;
}

export interface AutomationApprovalRequirement {
  readonly required: true;
  readonly requiredRoles: readonly UserRole[];
  readonly allowAiSelfApproval: false;
  readonly externalActionsRequirePerRunApproval: true;
}

export interface AutomationApprovalRecord {
  readonly decision: 'submitted' | 'approved' | 'rejected' | 'paused' | 'disabled' | 'activated';
  readonly actorId: string;
  readonly actorRole: UserRole;
  readonly actorType: 'human' | 'AI';
  readonly comment: string;
  readonly decidedAt: string;
}

export interface AutomationFailurePolicy {
  readonly onFailure: 'halt_and_record' | 'continue_next_action';
  readonly maxRetries: 0;
  readonly notifyOwner: boolean;
}

export interface AutomationDefinition {
  readonly automationId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly responsibleDivision: DivisionId | 'shared';
  readonly department: string;
  readonly name: string;
  readonly description: string;
  readonly ownerId: string;
  readonly ownerName: string;
  readonly createdBy: string;
  readonly state: AutomationLifecycleState;
  readonly trigger: AutomationTrigger;
  readonly conditions: readonly AutomationCondition[];
  readonly actions: readonly AutomationAction[];
  readonly approvalRequirement: AutomationApprovalRequirement;
  readonly approvalHistory: readonly AutomationApprovalRecord[];
  readonly failurePolicy: AutomationFailurePolicy;
  readonly liveExecutionEnabled: false;
  readonly autonomousExecutionEnabled: false;
  readonly isSeedBlueprint: boolean;
  readonly lastRunAt?: string;
  readonly lastRunStatus?: 'SIMULATED' | 'DRY_RUN' | 'SKIPPED_CONDITIONS' | 'FAILED';
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AutomationExecutionProposal {
  readonly proposalId: string;
  readonly actionId: string;
  readonly actionType: AutomationActionType;
  readonly title: string;
  readonly targetProviderId: string;
  readonly targetOperation: string;
  readonly sanitizedPayload: Readonly<Record<string, string | number | boolean>>;
  readonly approvalRequired: true;
  readonly approvedByHuman: boolean;
  readonly executionMode: 'DRY_RUN';
  readonly simulationStatus: 'SIMULATED' | 'SKIPPED' | 'FAILED';
  readonly simulatedResponse: Readonly<Record<string, string | number | boolean | string[]>>;
  readonly summary: string;
}

export interface AutomationExecution {
  readonly executionId: string;
  readonly automationId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly triggerType: AutomationTriggerType;
  readonly triggeredBy: string;
  readonly triggeredByRole: UserRole;
  readonly requestId: string;
  readonly mode: 'DRY_RUN';
  readonly status: 'SIMULATED' | 'SKIPPED_CONDITIONS' | 'FAILED';
  readonly conditionsMatched: boolean;
  readonly conditionResults: readonly {
    readonly field: AutomationConditionField;
    readonly operator: AutomationConditionOperator;
    readonly matched: boolean;
    readonly detail: string;
  }[];
  readonly proposals: readonly AutomationExecutionProposal[];
  readonly realExternalActionsExecuted: 0;
  readonly errorSummary?: string;
  readonly executedAt: string;
}

export interface CreateAutomationInput {
  readonly name: string;
  readonly description: string;
  readonly divisionScope: DivisionScope;
  readonly responsibleDivision: DivisionId | 'shared';
  readonly department: string;
  readonly ownerName: string;
  readonly trigger: AutomationTrigger;
  readonly conditions: readonly AutomationCondition[];
  readonly actions: readonly Omit<AutomationAction, 'requiresHumanApproval'>[];
  readonly failurePolicy?: Partial<AutomationFailurePolicy>;
}

export interface UpdateAutomationInput {
  readonly name?: string;
  readonly description?: string;
  readonly department?: string;
  readonly ownerName?: string;
  readonly trigger?: AutomationTrigger;
  readonly conditions?: readonly AutomationCondition[];
  readonly actions?: readonly Omit<AutomationAction, 'requiresHumanApproval'>[];
}
