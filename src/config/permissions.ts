import type { UserRole } from '../types/domain';

export interface RolePermissions {
  label: string;
  description: string;
  canViewAllDivisions: boolean;
  canApprove: boolean;
  canCreateAgents: boolean;
  canEditGoals: boolean;
  canCreateTasks: boolean;
  canVerifyTasks: boolean;
  canViewFinance: boolean;
  canRecordFinancialMutation: boolean;
  canViewAudit: boolean;
  canEditSettings: boolean;
}

/**
 * Frontend RBAC UI capability matrix (mirrors server/src/core/permissions/rbacPolicy.ts).
 * Authoritative access checks always execute server-side from verified Firebase custom claims.
 */
export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  owner: {
    label: 'Owner',
    description:
      'Full executive authority across Adziink & Tamkin Express, governance approvals, targets, and settings.',
    canViewAllDivisions: true,
    canApprove: true,
    canCreateAgents: true,
    canEditGoals: true,
    canCreateTasks: true,
    canVerifyTasks: true,
    canViewFinance: true,
    canRecordFinancialMutation: true,
    canViewAudit: true,
    canEditSettings: true,
  },
  ceo: {
    label: 'CEO',
    description:
      'Chief executive authority across permitted divisions, strategic governance, approvals, and planning targets.',
    canViewAllDivisions: true,
    canApprove: true,
    canCreateAgents: true,
    canEditGoals: true,
    canCreateTasks: true,
    canVerifyTasks: true,
    canViewFinance: true,
    canRecordFinancialMutation: true,
    canViewAudit: true,
    canEditSettings: true,
  },
  department_lead: {
    label: 'Department Lead',
    description:
      'Can manage tasks, strategies, and approval reviews within verified division boundaries.',
    canViewAllDivisions: false,
    canApprove: true,
    canCreateAgents: false,
    canEditGoals: true,
    canCreateTasks: true,
    canVerifyTasks: true,
    canViewFinance: true,
    canRecordFinancialMutation: false,
    canViewAudit: false,
    canEditSettings: false,
  },
  manager: {
    label: 'Manager',
    description:
      'Operational manager within assigned divisions; can manage tasks and strategy drafts without approval decision authority.',
    canViewAllDivisions: false,
    canApprove: false,
    canCreateAgents: false,
    canEditGoals: true,
    canCreateTasks: true,
    canVerifyTasks: true,
    canViewFinance: false,
    canRecordFinancialMutation: false,
    canViewAudit: false,
    canEditSettings: false,
  },
  employee: {
    label: 'Employee',
    description:
      'Operational contributor within assigned divisions; can create and update operational tasks.',
    canViewAllDivisions: false,
    canApprove: false,
    canCreateAgents: false,
    canEditGoals: false,
    canCreateTasks: true,
    canVerifyTasks: false,
    canViewFinance: false,
    canRecordFinancialMutation: false,
    canViewAudit: false,
    canEditSettings: false,
  },
  analyst: {
    label: 'Analyst',
    description:
      'Read-only analytical access across permitted divisions and dashboards. All mutations and approvals are disabled.',
    canViewAllDivisions: false,
    canApprove: false,
    canCreateAgents: false,
    canEditGoals: false,
    canCreateTasks: false,
    canVerifyTasks: false,
    canViewFinance: false,
    canRecordFinancialMutation: false,
    canViewAudit: false,
    canEditSettings: false,
  },
};
