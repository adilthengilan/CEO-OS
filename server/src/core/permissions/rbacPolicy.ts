import type { AuthenticatedContext, DivisionId, UserRole } from '../../types/api';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors';

export type BackendPermission =
  | 'workspace:read'
  | 'task:mutate'
  | 'strategy:mutate'
  | 'workforce:manage'
  | 'approval:decide'
  | 'financial:read'
  | 'financial:mutate'
  | 'integration:execute_external'
  | 'intelligence:request'
  | 'audit:read';

/**
 * Authoritative backend permission matrix.
 * Financial mutations, executive approvals, audit governance, and external
 * actions are strictly separated from ordinary operational task updates.
 */
export const BACKEND_ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<BackendPermission>> = {
  owner: new Set<BackendPermission>([
    'workspace:read',
    'task:mutate',
    'strategy:mutate',
    'workforce:manage',
    'approval:decide',
    'financial:read',
    'financial:mutate',
    'integration:execute_external',
    'intelligence:request',
    'audit:read',
  ]),
  ceo: new Set<BackendPermission>([
    'workspace:read',
    'task:mutate',
    'strategy:mutate',
    'workforce:manage',
    'approval:decide',
    'financial:read',
    'financial:mutate',
    'integration:execute_external',
    'intelligence:request',
    'audit:read',
  ]),
  department_lead: new Set<BackendPermission>([
    'workspace:read',
    'task:mutate',
    'strategy:mutate',
    'approval:decide',
    'financial:read',
    'intelligence:request',
  ]),
  manager: new Set<BackendPermission>([
    'workspace:read',
    'task:mutate',
    'strategy:mutate',
    'intelligence:request',
  ]),
  employee: new Set<BackendPermission>([
    'workspace:read',
    'task:mutate',
    'intelligence:request',
  ]),
  analyst: new Set<BackendPermission>([
    'workspace:read',
    'intelligence:request',
  ]),
};

export function hasPermission(role: UserRole, permission: BackendPermission): boolean {
  return BACKEND_ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function getPermissionsForRole(role: UserRole): BackendPermission[] {
  return Array.from(BACKEND_ROLE_PERMISSIONS[role] ?? []);
}

export function assertPermission(ctx: AuthenticatedContext, permission: BackendPermission): void {
  if (!ctx.authenticated) {
    throw new UnauthorizedError('Verified authentication is required for this operation.');
  }
  if (ctx.accountStatus !== 'active') {
    throw new ForbiddenError(`Account status "${ctx.accountStatus}" is not active.`);
  }
  if (!hasPermission(ctx.role, permission)) {
    throw new ForbiddenError(
      `Role "${ctx.role}" does not hold required permission "${permission}".`,
    );
  }
}

export function assertDivisionAccess(
  ctx: AuthenticatedContext,
  division: DivisionId | 'all',
): void {
  if (!ctx.authenticated) {
    throw new UnauthorizedError('Verified authentication is required for division access.');
  }
  if (division === 'all') {
    if (
      !ctx.allowedDivisions.includes('adziink') ||
      !ctx.allowedDivisions.includes('tamkin_express')
    ) {
      throw new ForbiddenError('Cross-division access requires access to all divisions.');
    }
    return;
  }
  if (!ctx.allowedDivisions.includes(division)) {
    throw new ForbiddenError(`Access to division "${division}" is not permitted.`);
  }
}
