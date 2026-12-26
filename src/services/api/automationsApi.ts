import type { DivisionId, DivisionScope, UserRole } from '../../types/domain';
import { ApiClientError, apiRequest } from './client';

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

export interface AutomationDefinitionItem {
  automationId: string;
  organizationId: string;
  divisionScope: DivisionScope;
  responsibleDivision: DivisionId | 'shared';
  department: string;
  name: string;
  description: string;
  ownerName: string;
  state: AutomationLifecycleState;
  trigger: {
    type: AutomationTriggerType;
    description: string;
    scheduleExpression?: string;
  };
  conditions: {
    field: AutomationConditionField;
    operator: AutomationConditionOperator;
    value: string | number | boolean | string[];
  }[];
  actions: {
    actionId: string;
    type: AutomationActionType;
    title: string;
    targetProviderId?: string;
    targetOperation?: string;
    requiresHumanApproval: true;
    payloadTemplate: Record<string, string | number | boolean>;
  }[];
  approvalHistory: {
    decision: string;
    actorId: string;
    actorRole: UserRole;
    actorType: 'human' | 'AI';
    comment: string;
    decidedAt: string;
  }[];
  liveExecutionEnabled: false;
  autonomousExecutionEnabled: false;
  isSeedBlueprint: boolean;
  lastRunAt?: string;
  lastRunStatus?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationExecutionItem {
  executionId: string;
  automationId: string;
  mode: 'DRY_RUN';
  status: 'SIMULATED' | 'SKIPPED_CONDITIONS' | 'FAILED';
  conditionsMatched: boolean;
  conditionResults: {
    field: string;
    operator: string;
    matched: boolean;
    detail: string;
  }[];
  proposals: {
    proposalId: string;
    actionId: string;
    actionType: string;
    title: string;
    targetProviderId: string;
    targetOperation: string;
    sanitizedPayload: Record<string, string | number | boolean>;
    approvalRequired: true;
    approvedByHuman: boolean;
    executionMode: 'DRY_RUN';
    simulationStatus: 'SIMULATED' | 'SKIPPED' | 'FAILED';
    simulatedResponse: Record<string, string | number | boolean | string[]>;
    summary: string;
  }[];
  realExternalActionsExecuted: 0;
  errorSummary?: string;
  executedAt: string;
}

export interface CreateAutomationPayload {
  name: string;
  description: string;
  divisionScope: DivisionScope;
  responsibleDivision: DivisionId | 'shared';
  department: string;
  ownerName: string;
  trigger: {
    type: AutomationTriggerType;
    description: string;
    scheduleExpression?: string;
  };
  conditions: {
    field: AutomationConditionField;
    operator: AutomationConditionOperator;
    value: string | number | boolean;
  }[];
  actions: {
    type: AutomationActionType;
    title: string;
    payloadTemplate: Record<string, string | number | boolean>;
  }[];
}

function throwIfFailed(
  ok: boolean,
  status: number,
  data: { error?: { message?: string; code?: string; requestId?: string }; message?: string },
  fallback: string,
) {
  if (!ok) {
    throw new ApiClientError(
      data?.error?.message ?? data?.message ?? fallback,
      status,
      data?.error?.code ?? 'automation_api_error',
      data?.error?.requestId,
    );
  }
}

export async function fetchAutomations(
  divisionScope?: DivisionScope,
): Promise<AutomationDefinitionItem[]> {
  const query = divisionScope ? `?divisionScope=${encodeURIComponent(divisionScope)}` : '';
  const { ok, status, data } = await apiRequest<{
    data: AutomationDefinitionItem[];
    error?: { message?: string; code?: string; requestId?: string };
    message?: string;
  }>(`/api/automations${query}`);
  throwIfFailed(ok, status, data, 'Failed to load automations.');
  return data.data ?? [];
}

export async function createAutomation(
  payload: CreateAutomationPayload,
): Promise<AutomationDefinitionItem> {
  const { ok, status, data } = await apiRequest<
    AutomationDefinitionItem & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >('/api/automations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  throwIfFailed(ok, status, data, 'Failed to create automation.');
  return data;
}

export async function submitAutomation(automationId: string): Promise<AutomationDefinitionItem> {
  const { ok, status, data } = await apiRequest<
    AutomationDefinitionItem & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >(`/api/automations/${encodeURIComponent(automationId)}/submit`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  throwIfFailed(ok, status, data, 'Failed to submit automation for approval.');
  return data;
}

export async function approveAutomation(
  automationId: string,
  activate = false,
): Promise<AutomationDefinitionItem> {
  const { ok, status, data } = await apiRequest<
    AutomationDefinitionItem & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >(`/api/automations/${encodeURIComponent(automationId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({ activate }),
  });
  throwIfFailed(ok, status, data, 'Failed to approve automation.');
  return data;
}

export async function pauseAutomation(automationId: string): Promise<AutomationDefinitionItem> {
  const { ok, status, data } = await apiRequest<
    AutomationDefinitionItem & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >(`/api/automations/${encodeURIComponent(automationId)}/pause`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  throwIfFailed(ok, status, data, 'Failed to pause automation.');
  return data;
}

export async function disableAutomation(automationId: string): Promise<AutomationDefinitionItem> {
  const { ok, status, data } = await apiRequest<
    AutomationDefinitionItem & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >(`/api/automations/${encodeURIComponent(automationId)}/disable`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  throwIfFailed(ok, status, data, 'Failed to disable automation.');
  return data;
}

export async function runAutomationDryRun(
  automationId: string,
  params: { triggerContext?: Record<string, unknown>; humanApprovedForRun?: boolean },
): Promise<AutomationExecutionItem> {
  const { ok, status, data } = await apiRequest<
    AutomationExecutionItem & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >(`/api/automations/${encodeURIComponent(automationId)}/dry-run`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
  throwIfFailed(ok, status, data, 'Failed to execute automation dry-run.');
  return data;
}

export async function fetchAutomationHistory(
  automationId: string,
): Promise<AutomationExecutionItem[]> {
  const { ok, status, data } = await apiRequest<{
    data: AutomationExecutionItem[];
    error?: { message?: string; code?: string; requestId?: string };
    message?: string;
  }>(`/api/automations/${encodeURIComponent(automationId)}/history`);
  throwIfFailed(ok, status, data, 'Failed to load execution history.');
  return data.data ?? [];
}
