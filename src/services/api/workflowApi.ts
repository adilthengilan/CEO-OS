import type {
  Department,
  DivisionAssignment,
  DivisionFilterScope,
} from '../../../shared/domain/models';
import { apiRequest, ApiClientError, type ApiErrorEnvelope } from './client';

export type WorkflowState =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'BLOCKED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type WorkflowApprovalStatus =
  | 'NOT_SUBMITTED'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CHANGES_REQUESTED'
  | 'CANCELLED';

export type WorkflowSourceType =
  | 'ceo_intelligence'
  | 'executive_agent'
  | 'proposed_strategy'
  | 'task_plan'
  | 'template'
  | 'manual_ceo';

export type WorkflowPriority = 'critical' | 'high' | 'medium' | 'low';

export type WorkflowTaskStatus =
  | 'draft'
  | 'planned'
  | 'in_progress_demo'
  | 'blocked'
  | 'completed_demo';

export interface WorkflowTaskDraft {
  taskId: string;
  workflowId: string;
  title: string;
  description: string;
  departmentId: Department['key'];
  proposedAssigneeId: string;
  proposedAssigneeLabel: string;
  priority: WorkflowPriority;
  status: WorkflowTaskStatus;
  estimatedEffort: string;
  proposedDueDate: string;
  dependencies: string[];
  approvalStatus: 'pending_review' | 'approved_plan' | 'changes_requested' | 'rejected';
  milestoneId?: string;
}

export interface WorkflowTaskDependency {
  taskId: string;
  dependsOnTaskId: string;
  reason: string;
}

export interface WorkflowMilestone {
  milestoneId: string;
  title: string;
  targetDate: string;
  successCriteria: string;
  linkedTaskIds: string[];
  status: 'planned' | 'completed_demo' | 'overdue_planned';
}

export interface WorkflowApprovalRecord {
  approvalId: string;
  workflowId: string;
  requestedBy: string;
  reviewedBy?: string;
  decision: 'submitted' | 'approved' | 'rejected' | 'changes_requested' | 'cancelled';
  comments: string;
  createdAt: string;
  reviewedAt?: string;
  organizationId: string;
  divisionId: DivisionAssignment;
  dataOrigin: 'demo_seed' | 'demo_runtime';
  authorizationPolicy: 'local_preview_demo_policy' | 'verified_role_policy';
  executionTriggered: false;
}

export interface WorkflowHistoryEntry {
  id: string;
  timestamp: string;
  action: string;
  fromState?: WorkflowState;
  toState: WorkflowState;
  actorLabel: string;
  note: string;
}

export interface WorkflowRecord {
  workflowId: string;
  organizationId: string;
  divisionId: DivisionAssignment;
  title: string;
  description: string;
  sourceType: WorkflowSourceType;
  sourceReference: string;
  objective: string;
  priority: WorkflowPriority;
  department: Department['key'] | 'company';
  proposedOwner: string;
  proposedStartDate: string;
  proposedDueDate: string;
  tasks: WorkflowTaskDraft[];
  dependencies: WorkflowTaskDependency[];
  milestones: WorkflowMilestone[];
  successCriteria: string[];
  kpiTargets: {
    key: string;
    label: string;
    targetValue: string;
    unit: 'AED' | '%' | 'count' | 'days';
    isPlanningAssumption: true;
  }[];
  risks: string[];
  assumptions: string[];
  status: WorkflowState;
  approvalStatus: WorkflowApprovalStatus;
  approvalHistory: WorkflowApprovalRecord[];
  stateHistory: WorkflowHistoryEntry[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  dataOrigin: 'demo_seed' | 'demo_runtime';
  mode: 'DEMO_WORKFLOW';
  sourceAiMode?: 'DEMO_AI' | 'LIVE_AI';
  sourceAiModel?: string;
  executionEnabled: false;
  executionStatus: 'NOT_EXECUTED';
  approvalRequired: true;
}

export interface WorkflowTemplate {
  templateId: string;
  name: string;
  description: string;
  divisionId: DivisionAssignment;
  primaryDepartment: Department['key'] | 'company';
  objective: string;
  priority: WorkflowPriority;
  plannedDurationDays: number;
  isDemoTemplate: true;
  milestones: { key: string; title: string; dayOffset: number; successCriteria: string }[];
  tasks: {
    key: string;
    title: string;
    description: string;
    departmentId: Department['key'];
    priority: WorkflowPriority;
    estimatedEffort: string;
    dayOffset: number;
    dependsOnKeys: string[];
    milestoneKey: string;
  }[];
}

export interface WorkflowProgressReport {
  workflowId: string;
  status: WorkflowState;
  totalTasks: number;
  completedDraftTasks: number;
  inProgressDraftTasks: number;
  blockedDraftTasks: number;
  pendingDraftTasks: number;
  completionPct: number;
  totalMilestones: number;
  overduePlannedMilestones: number;
  blockedTaskIds: string[];
  plannedDurationDays: number;
  mode: 'DEMO_WORKFLOW';
  executionStatus: 'NOT_EXECUTED';
}

export interface DependencyGraphReport {
  workflowId: string;
  nodeCount: number;
  edgeCount: number;
  topologicalOrder: string[];
  edges: WorkflowTaskDependency[];
  blockedTaskIds: string[];
  rootTaskIds: string[];
}

export interface WorkflowAnalyticsSummary {
  organizationId: string;
  divisionScope: DivisionFilterScope;
  isDemoData: true;
  totalWorkflows: number;
  draftWorkflows: number;
  pendingApprovals: number;
  approvedPlans: number;
  inProgressWorkflows: number;
  blockedWorkflows: number;
  completedDemoWorkflows: number;
  rejectedWorkflows: number;
  cancelledWorkflows: number;
  tasksByDepartment: Record<string, number>;
  workloadByProposedOwner: { owner: string; taskCount: number }[];
  averagePlannedDurationDays: number;
  overduePlannedMilestones: number;
  executionEnabled: false;
  mode: 'DEMO_WORKFLOW';
  executionStatus: 'NOT_EXECUTED';
}

function toClientError(status: number, data: unknown, fallback: string): ApiClientError {
  const envelope = data as ApiErrorEnvelope | undefined;
  return new ApiClientError(
    envelope?.error?.message ?? envelope?.message ?? fallback,
    status,
    envelope?.error?.code ?? 'api_error',
    envelope?.error?.requestId,
  );
}

function scopeQuery(scope: DivisionFilterScope): string {
  return scope !== 'all' ? `?divisionScope=${encodeURIComponent(scope)}` : '';
}

export async function fetchWorkflows(scope: DivisionFilterScope): Promise<WorkflowRecord[]> {
  const res = await apiRequest<{ data: WorkflowRecord[] }>(`/api/workflows${scopeQuery(scope)}`);
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to load workflows');
  return res.data.data;
}

export async function fetchWorkflowAnalytics(
  scope: DivisionFilterScope,
): Promise<WorkflowAnalyticsSummary> {
  const res = await apiRequest<WorkflowAnalyticsSummary>(
    `/api/workflows/analytics${scopeQuery(scope)}`,
  );
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to load workflow analytics');
  return res.data;
}

export async function fetchWorkflowTemplates(
  scope: DivisionFilterScope,
): Promise<WorkflowTemplate[]> {
  const res = await apiRequest<{ data: WorkflowTemplate[] }>(
    `/api/workflows/templates${scopeQuery(scope)}`,
  );
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to load workflow templates');
  return res.data.data;
}

export async function fetchPendingApprovals(scope: DivisionFilterScope): Promise<WorkflowRecord[]> {
  const res = await apiRequest<{ data: WorkflowRecord[] }>(
    `/api/workflows/approvals/pending${scopeQuery(scope)}`,
  );
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to load pending approvals');
  return res.data.data;
}

export async function fetchWorkflowProgress(
  workflowId: string,
  scope: DivisionFilterScope,
): Promise<WorkflowProgressReport> {
  const res = await apiRequest<WorkflowProgressReport>(
    `/api/workflows/${encodeURIComponent(workflowId)}/progress${scopeQuery(scope)}`,
  );
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to load progress');
  return res.data;
}

export async function fetchWorkflowDependencies(
  workflowId: string,
  scope: DivisionFilterScope,
): Promise<DependencyGraphReport> {
  const res = await apiRequest<{ data: DependencyGraphReport }>(
    `/api/workflows/${encodeURIComponent(workflowId)}/dependencies${scopeQuery(scope)}`,
  );
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to load dependencies');
  return res.data.data;
}

export async function createManualWorkflow(payload: {
  title: string;
  description: string;
  objective: string;
  divisionId: DivisionAssignment;
  department: Department['key'] | 'company';
  priority: WorkflowPriority;
  proposedDueDate?: string;
  tasks?: {
    title: string;
    departmentId: Department['key'];
    priority: WorkflowPriority;
    estimatedEffort: string;
    proposedDueDate?: string;
  }[];
}): Promise<WorkflowRecord> {
  const res = await apiRequest<{ data: WorkflowRecord }>('/api/workflows', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to create workflow');
  return res.data.data;
}

export async function generateWorkflow(payload: {
  sourceType: WorkflowSourceType;
  divisionScope: DivisionFilterScope;
  templateId?: string;
  agentId?: string;
  prompt?: string;
  titleOverride?: string;
}): Promise<WorkflowRecord> {
  const res = await apiRequest<{ data: WorkflowRecord }>('/api/workflows/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to generate workflow');
  return res.data.data;
}

export async function patchWorkflow(
  workflowId: string,
  patch: {
    status?: WorkflowState;
    tasks?: WorkflowTaskDraft[];
    title?: string;
    description?: string;
  },
  scope: DivisionFilterScope,
): Promise<WorkflowRecord> {
  const res = await apiRequest<{ data: WorkflowRecord }>(
    `/api/workflows/${encodeURIComponent(workflowId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ ...patch, divisionScope: scope }),
    },
  );
  if (!res.ok) throw toClientError(res.status, res.data, 'Failed to update workflow');
  return res.data.data;
}

export async function workflowLifecycleAction(
  workflowId: string,
  action: 'submit' | 'approve' | 'reject' | 'request-changes' | 'cancel',
  scope: DivisionFilterScope,
  comments?: string,
): Promise<WorkflowRecord> {
  const res = await apiRequest<{ data: WorkflowRecord }>(
    `/api/workflows/${encodeURIComponent(workflowId)}/${action}`,
    {
      method: 'POST',
      body: JSON.stringify({ divisionScope: scope, comments }),
    },
  );
  if (!res.ok) throw toClientError(res.status, res.data, `Workflow ${action} failed`);
  return res.data.data;
}
