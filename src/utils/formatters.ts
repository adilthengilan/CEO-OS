import { CANONICAL_ORGANIZATION_ID, filterByOrganizationAndDivision } from '../../shared/domain/isolation';
import type {
  AgentStatus,
  ApprovalStatus,
  DepartmentId,
  DivisionId,
  DivisionScope,
  GoalStatus,
  TaskPriority,
  TaskStatus,
  VerificationStatus,
} from '../types/domain';

export function formatAed(amount: number, compact = false): string {
  if (compact) {
    if (Math.abs(amount) >= 1_000_000) {
      return `AED ${(amount / 1_000_000).toFixed(2)}M`;
    }
    if (Math.abs(amount) >= 1_000) {
      return `AED ${Math.round(amount / 1_000).toLocaleString('en-AE')}K`;
    }
  }
  return `AED ${Math.round(amount).toLocaleString('en-AE')}`;
}

export function formatPercent(value: number, total: number): string {
  if (total <= 0) return '0%';
  return `${Math.min(999, Math.round((value / total) * 100))}%`;
}

export function formatTimestampGst(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${mins} GST`;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function divisionLabel(division: DivisionId | 'shared' | DivisionScope): string {
  switch (division) {
    case 'adziink':
      return 'Adziink';
    case 'tamkin_express':
      return 'Tamkin Express';
    case 'shared':
      return 'Shared / Both';
    default:
      return 'All Divisions';
  }
}

export function matchesDivisionScope(
  recordDivision: DivisionId | 'shared',
  scope: DivisionScope,
): boolean {
  return (
    filterByOrganizationAndDivision(
      [{ organizationId: CANONICAL_ORGANIZATION_ID, divisionId: recordDivision }],
      {
        organizationId: CANONICAL_ORGANIZATION_ID,
        authorizedDivisions: ['adziink', 'tamkin_express'],
        requestedScope: scope,
        includeSharedInSingleDivision: true,
      },
    ).length === 1
  );
}

export function departmentLabel(id: DepartmentId | 'company'): string {
  const map: Record<DepartmentId | 'company', string> = {
    company: 'Company-Wide',
    sales: 'Sales',
    marketing: 'Marketing',
    operations: 'Operations',
    finance: 'Finance',
    technology: 'Technology',
  };
  return map[id];
}

export function taskStatusLabel(status: TaskStatus): string {
  const map: Record<TaskStatus, string> = {
    backlog: 'Backlog',
    in_progress: 'In Progress',
    blocked: 'Blocked',
    review: 'In Review',
    done: 'Completed',
  };
  return map[status];
}

export function priorityLabel(priority: TaskPriority): string {
  const map: Record<TaskPriority, string> = {
    critical: 'Critical',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  };
  return map[priority];
}

export function verificationLabel(status: VerificationStatus): string {
  const map: Record<VerificationStatus, string> = {
    pending: 'Pending',
    awaiting_review: 'Awaiting Review',
    verified: 'Verified',
    rejected: 'Returned',
  };
  return map[status];
}

export function agentStatusLabel(status: AgentStatus): string {
  const map: Record<AgentStatus, string> = {
    configured: 'Spec Ready',
    standby: 'Standby',
    paused: 'Paused',
    active_human: 'Active (Human)',
    draft: 'Draft Spec',
  };
  return map[status];
}

export function goalStatusLabel(status: GoalStatus): string {
  const map: Record<GoalStatus, string> = {
    on_track: 'On Track',
    at_risk: 'At Risk',
    behind: 'Behind Pace',
    completed: 'Achieved',
  };
  return map[status];
}

export function approvalStatusLabel(status: ApprovalStatus): string {
  const map: Record<ApprovalStatus, string> = {
    pending: 'Pending Review',
    approved: 'Approved',
    rejected: 'Rejected',
  };
  return map[status];
}

export function semanticTextClass(
  state: 'good' | 'warn' | 'bad' | 'neutral' | 'accent',
): string {
  switch (state) {
    case 'good':
      return 'text-emerald-400';
    case 'warn':
      return 'text-amber-400';
    case 'bad':
      return 'text-rose-400';
    case 'accent':
      return 'text-[#5B8CFF]';
    default:
      return 'text-slate-400';
  }
}

export function generateId(prefix: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${rand}`;
}
