import type { AuthenticatedContext, DivisionScope } from '../../types/api';
import { ForbiddenError } from '../../utils/errors';
import { assertDivisionAccess, assertPermission } from '../permissions/rbacPolicy';
import type { IntegrationCatalogEntry, IntegrationCapability } from './types';

/**
 * Enforces RBAC, organization isolation, division boundaries, and human-only
 * approval rules for integration discovery, testing, and dry-run execution.
 */
export class IntegrationPermissionService {
  assertCanRead(ctx: AuthenticatedContext, divisionScope: DivisionScope): void {
    assertPermission(ctx, 'workspace:read');
    assertDivisionAccess(ctx, divisionScope);
  }

  assertCanTestConnection(ctx: AuthenticatedContext, divisionScope: DivisionScope): void {
    assertPermission(ctx, 'workspace:read');
    assertDivisionAccess(ctx, divisionScope);
    if (ctx.role === 'employee' || ctx.role === 'analyst') {
      throw new ForbiddenError(
        `Role "${ctx.role}" is not permitted to run integration connection tests.`,
      );
    }
  }

  assertCanProposeConfig(ctx: AuthenticatedContext, divisionScope: DivisionScope): void {
    assertPermission(ctx, 'workforce:manage');
    assertDivisionAccess(ctx, divisionScope);
  }

  assertCanApproveExecution(ctx: AuthenticatedContext, divisionScope: DivisionScope): void {
    assertPermission(ctx, 'approval:decide');
    assertDivisionAccess(ctx, divisionScope);
  }

  assertProviderAllowedForDivision(
    entry: IntegrationCatalogEntry,
    divisionScope: DivisionScope,
  ): void {
    if (divisionScope === 'all') return;
    if (!entry.supportedDivisions.includes(divisionScope)) {
      throw new ForbiddenError(
        `Provider "${entry.providerId}" is not enabled for division "${divisionScope}".`,
      );
    }
  }

  assertOrganizationMatch(ctx: AuthenticatedContext, resourceOrganizationId: string): void {
    if (ctx.organizationId !== resourceOrganizationId) {
      throw new ForbiddenError('Cross-organization integration access is forbidden.');
    }
  }

  requiresHumanApproval(capability: IntegrationCapability): boolean {
    return capability.approvalRequired || capability.direction !== 'read';
  }
}
