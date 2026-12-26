import type {
  CanonicalDivisionId,
  Deal,
  Division,
  DivisionAssignment,
  DivisionFilterScope,
  ConsolidatedRevenueBreakdown,
  RevenueStreamTarget,
} from './models';
import { addFils, divideFilsRounded, aedToFils } from './money';
import { RevenueStreamKey } from './models';

export const CANONICAL_ORGANIZATION_ID = 'org-ceo-os-uae';
export const CANONICAL_ORGANIZATION_NAME = 'Adziink Group';

/**
 * Initial illustrative planning targets (NOT actual revenue).
 * Sums strictly to AED 1,000,000/yr (AED 83,333.33/mo exact; displayed AED 83,333/mo).
 */
export const INITIAL_REVENUE_STREAM_TARGETS: readonly RevenueStreamTarget[] = [
  {
    stream: RevenueStreamKey.BusinessSetup,
    label: 'Business Setup',
    primaryDivisionId: 'tamkin_express',
    annualPlanningTargetFils: aedToFils(420_000),
    monthlyPlanningTargetFils: divideFilsRounded(aedToFils(420_000), 12),
    isPlanningTarget: true,
  },
  {
    stream: RevenueStreamKey.Marketing,
    label: 'Marketing',
    primaryDivisionId: 'adziink',
    annualPlanningTargetFils: aedToFils(360_000),
    monthlyPlanningTargetFils: divideFilsRounded(aedToFils(360_000), 12),
    isPlanningTarget: true,
  },
  {
    stream: RevenueStreamKey.Technology,
    label: 'Technology',
    primaryDivisionId: 'adziink',
    annualPlanningTargetFils: aedToFils(220_000),
    monthlyPlanningTargetFils: divideFilsRounded(aedToFils(220_000), 12),
    isPlanningTarget: true,
  },
];

export const ANNUAL_ECOSYSTEM_TARGET_FILS = aedToFils(1_000_000);
export const MONTHLY_ECOSYSTEM_TARGET_FILS = aedToFils(83_333);

/**
 * Normalizes supported division strings (supports 'tamkin' alias for backward compatibility
 * while always returning canonical 'adziink' | 'tamkin_express' | 'all').
 */
export function normalizeDivisionScope(raw: string | undefined): DivisionFilterScope | null {
  if (raw === undefined || raw === '' || raw === 'all') return 'all';
  if (raw === 'adziink') return 'adziink';
  if (raw === 'tamkin_express' || raw === 'tamkin') return 'tamkin_express';
  return null;
}

export function normalizeDivisionId(raw: string | undefined): CanonicalDivisionId | null {
  if (raw === 'adziink') return 'adziink';
  if (raw === 'tamkin_express' || raw === 'tamkin') return 'tamkin_express';
  return null;
}

export interface ScopedEntity {
  readonly organizationId: string;
  readonly divisionId: DivisionAssignment;
}

/**
 * Centralized organization and division isolation filter.
 * Enforces:
 * 1. Strict organization match (no cross-tenant leakage).
 * 2. Caller's authorized division list (never trusts client-requested divisionId alone).
 * 3. Requested scope ('all' | 'adziink' | 'tamkin_express') — strict isolation so
 *    'adziink' shows only Adziink records (plus shared only when explicitly opted in)
 *    and 'tamkin_express' shows only Tamkin Express records.
 */
export function filterByOrganizationAndDivision<T extends ScopedEntity>(
  records: readonly T[],
  options: {
    readonly organizationId: string;
    readonly authorizedDivisions: readonly CanonicalDivisionId[];
    readonly requestedScope: DivisionFilterScope;
    readonly includeSharedInSingleDivision?: boolean;
  },
): T[] {
  const {
    organizationId,
    authorizedDivisions,
    requestedScope,
    includeSharedInSingleDivision = false,
  } = options;
  const authSet = new Set<CanonicalDivisionId>(authorizedDivisions);

  return records.filter((record) => {
    if (record.organizationId !== organizationId) return false;

    if (requestedScope === 'all') {
      if (record.divisionId === 'shared') {
        return authSet.size > 0;
      }
      return authSet.has(record.divisionId);
    }

    // Requested a specific division — verify caller is authorized for it first.
    if (!authSet.has(requestedScope)) {
      return false;
    }

    if (record.divisionId === requestedScope) {
      return true;
    }

    if (includeSharedInSingleDivision && record.divisionId === 'shared') {
      return true;
    }

    return false;
  });
}

/**
 * Computes consolidated revenue totals across deals WITHOUT merging or losing
 * the original per-division attribution. All arithmetic uses exact integer fils.
 */
export function buildConsolidatedRevenueBreakdown(params: {
  readonly organizationId: string;
  readonly divisions: readonly Division[];
  readonly deals: readonly Deal[];
  readonly authorizedDivisions: readonly CanonicalDivisionId[];
  readonly requestedScope: DivisionFilterScope;
  readonly streamTargets?: readonly RevenueStreamTarget[];
}): ConsolidatedRevenueBreakdown {
  const targets = params.streamTargets ?? INITIAL_REVENUE_STREAM_TARGETS;
  const scopedDeals = filterByOrganizationAndDivision(params.deals, {
    organizationId: params.organizationId,
    authorizedDivisions: params.authorizedDivisions,
    requestedScope: params.requestedScope,
    includeSharedInSingleDivision: false,
  });

  const scopedStreamTargets =
    params.requestedScope === 'all'
      ? targets
      : targets.filter((t) => t.primaryDivisionId === params.requestedScope);

  const scopedDivisions = params.divisions.filter(
    (d) =>
      d.organizationId === params.organizationId &&
      params.authorizedDivisions.includes(d.divisionId) &&
      (params.requestedScope === 'all' || d.divisionId === params.requestedScope),
  );

  const byDivision = scopedDivisions.map((div) => {
    const divDeals = scopedDeals.filter((d) => d.divisionId === div.divisionId);
    return {
      divisionId: div.divisionId,
      divisionName: div.name,
      bookedFils: addFils(...divDeals.map((d) => d.bookedFils)),
      invoicedFils: addFils(...divDeals.map((d) => d.invoicedFils)),
      collectedFils: addFils(...divDeals.map((d) => d.collectedFils)),
      recognizedFils: addFils(...divDeals.map((d) => d.recognizedFils)),
      planningTargetFils: div.annualPlanningTargetFils,
    };
  });

  const annualTargetFils = addFils(...scopedStreamTargets.map((t) => t.annualPlanningTargetFils));
  const monthlyTargetFils = addFils(
    ...scopedStreamTargets.map((t) => t.monthlyPlanningTargetFils),
  );

  return {
    organizationId: params.organizationId,
    scope: params.requestedScope,
    isPlanningTargetData: true,
    currency: 'AED',
    annualTargetFils,
    monthlyTargetFils,
    streamTargets: scopedStreamTargets,
    totals: {
      bookedFils: addFils(...byDivision.map((d) => d.bookedFils)),
      invoicedFils: addFils(...byDivision.map((d) => d.invoicedFils)),
      collectedFils: addFils(...byDivision.map((d) => d.collectedFils)),
      recognizedFils: addFils(...byDivision.map((d) => d.recognizedFils)),
    },
    byDivision,
  };
}
