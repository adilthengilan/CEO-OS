import type { CompanyContextSnapshot } from '../types/intelligence';
import { formatFinancialContextForLLM } from './FinancialContextFormatter';
import { estimateTokens } from '../rate-limits/TokenBudgetManager';

export interface ContextOptimizationReport {
  readonly compactContext: Record<string, unknown>;
  readonly prioritizedSections: readonly string[];
  readonly deduplicatedItemsRemoved: number;
  readonly truncated: boolean;
  readonly truncationNote: string | null;
  readonly estimatedTokensBefore: number;
  readonly estimatedTokensAfter: number;
  readonly tokensSaved: number;
}

export interface CompactSharedCompanyContext {
  readonly contextTimestamp: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly divisionScope: CompanyContextSnapshot['divisionScope'];
  readonly currency: 'AED';
  readonly fiscalYear: number;
  readonly isDemoData: true;
  readonly isPlanningTargetData: true;
  readonly operations: CompanyContextSnapshot['operations'];
  readonly divisionsOperational: readonly {
    readonly divisionId: string;
    readonly name: string;
    readonly activeClientsCount: number;
    readonly qualifiedLeadsCount: number;
    readonly openLeadsCount: number;
    readonly dealsCount: number;
    readonly activeProjectsCount: number;
    readonly atRiskProjectsCount: number;
    readonly pendingTasksCount: number;
    readonly overdueTasksCount: number;
    readonly blockedTasksCount: number;
  }[];
  readonly departmentsSummary: readonly {
    readonly key: string;
    readonly name: string;
    readonly divisionId: string;
    readonly status: string;
    readonly headcountHuman: number;
  }[];
}

/**
 * Removes duplicate strings or structured entries deterministically while preserving order.
 */
export function deduplicateContextEntries<T>(items: readonly T[]): {
  readonly items: T[];
  readonly removedCount: number;
} {
  const seen = new Set<string>();
  const out: T[] = [];
  let removedCount = 0;

  for (const item of items) {
    const key =
      typeof item === 'string'
        ? `s:${item.trim().toLowerCase()}`
        : `o:${JSON.stringify(item)}`;
    if (seen.has(key)) {
      removedCount += 1;
      continue;
    }
    seen.add(key);
    out.push(item);
  }
  return { items: out, removedCount };
}

/**
 * Builds a compact, finance-neutral shared operational context suitable for reuse across
 * all specialist advisors in a multi-agent briefing. Contains zero monetary/target fields.
 */
export function buildCompactSharedContext(
  snapshot: CompanyContextSnapshot,
): CompactSharedCompanyContext {
  return {
    contextTimestamp: snapshot.contextTimestamp,
    organizationId: snapshot.organizationId,
    organizationName: snapshot.organizationName,
    divisionScope: snapshot.divisionScope,
    currency: snapshot.currency,
    fiscalYear: snapshot.fiscalYear,
    isDemoData: true,
    isPlanningTargetData: true,
    operations: snapshot.operations,
    divisionsOperational: snapshot.divisions.map((div) => ({
      divisionId: div.divisionId,
      name: div.name,
      activeClientsCount: div.activeClientsCount,
      qualifiedLeadsCount: div.qualifiedLeadsCount,
      openLeadsCount: div.openLeadsCount,
      dealsCount: div.dealsCount,
      activeProjectsCount: div.activeProjectsCount,
      atRiskProjectsCount: div.atRiskProjectsCount,
      pendingTasksCount: div.pendingTasksCount,
      overdueTasksCount: div.overdueTasksCount,
      blockedTasksCount: div.blockedTasksCount,
    })),
    departmentsSummary: snapshot.departments.map((d) => ({
      key: d.key,
      name: d.name,
      divisionId: d.divisionId,
      status: d.status,
      headcountHuman: d.headcountHuman,
    })),
  };
}

/**
 * Produces an optimized, deduplicated, role-isolated LLM payload with explicit truncation
 * disclosure and token savings accounting. Preserves exact FinancialContextFormatter
 * AED formatting (zero raw *Fils keys).
 */
export function optimizeContextPayload(params: {
  readonly context: Record<string, unknown>;
  readonly maxChars?: number;
  readonly maxTaskItems?: number;
  readonly maxInitiativeItems?: number;
  readonly maxGoalItems?: number;
}): ContextOptimizationReport {
  const maxChars = params.maxChars ?? 10_000;
  const maxTaskItems = params.maxTaskItems ?? 12;
  const maxInitiativeItems = params.maxInitiativeItems ?? 8;
  const maxGoalItems = params.maxGoalItems ?? 8;

  const beforeFormatted = formatFinancialContextForLLM(params.context);
  const beforeJson = JSON.stringify(beforeFormatted);
  const estimatedTokensBefore = estimateTokens(beforeJson);

  const snapshotRaw =
    params.context.snapshot && typeof params.context.snapshot === 'object'
      ? (params.context.snapshot as Record<string, unknown>)
      : params.context;

  let removedDuplicates = 0;
  const truncatedSections: string[] = [];
  const prioritizedSections: string[] = [];

  const compactSnapshot: Record<string, unknown> = {};

  // Priority 1: Identity, scope & classification
  for (const key of [
    'contextTimestamp',
    'organizationId',
    'organizationName',
    'divisionScope',
    'currency',
    'fiscalYear',
    'isDemoData',
    'isPlanningTargetData',
  ]) {
    if (key in snapshotRaw && snapshotRaw[key] !== undefined) {
      compactSnapshot[key] = snapshotRaw[key];
    }
  }
  prioritizedSections.push('identity_and_scope');

  // Priority 2: Authorized financials (already stripped upstream for non-CFO agents)
  if ('targets' in snapshotRaw && snapshotRaw.targets !== undefined) {
    compactSnapshot.targets = snapshotRaw.targets;
    prioritizedSections.push('authorized_targets');
  }
  if ('revenue' in snapshotRaw && snapshotRaw.revenue !== undefined) {
    compactSnapshot.revenue = snapshotRaw.revenue;
    prioritizedSections.push('authorized_revenue');
  }

  // Priority 3: Operational health & division/department summaries
  if ('divisions' in snapshotRaw && Array.isArray(snapshotRaw.divisions)) {
    const dedup = deduplicateContextEntries(snapshotRaw.divisions);
    removedDuplicates += dedup.removedCount;
    compactSnapshot.divisions = dedup.items;
    prioritizedSections.push('divisions');
  }
  if ('operations' in snapshotRaw && snapshotRaw.operations !== undefined) {
    compactSnapshot.operations = snapshotRaw.operations;
    prioritizedSections.push('operations');
  }
  if ('departments' in snapshotRaw && Array.isArray(snapshotRaw.departments)) {
    const dedup = deduplicateContextEntries(snapshotRaw.departments);
    removedDuplicates += dedup.removedCount;
    compactSnapshot.departments = dedup.items;
    prioritizedSections.push('departments');
  }

  // Priority 4: Goals & strategic initiatives (deduplicated + bounded)
  if ('goals' in snapshotRaw && Array.isArray(snapshotRaw.goals)) {
    const dedup = deduplicateContextEntries(snapshotRaw.goals);
    removedDuplicates += dedup.removedCount;
    if (dedup.items.length > maxGoalItems) {
      truncatedSections.push(`goals (${maxGoalItems}/${dedup.items.length})`);
      compactSnapshot.goals = dedup.items.slice(0, maxGoalItems);
    } else {
      compactSnapshot.goals = dedup.items;
    }
    prioritizedSections.push('goals');
  }

  if ('initiatives' in snapshotRaw && Array.isArray(snapshotRaw.initiatives)) {
    const dedup = deduplicateContextEntries(snapshotRaw.initiatives);
    removedDuplicates += dedup.removedCount;
    if (dedup.items.length > maxInitiativeItems) {
      truncatedSections.push(`initiatives (${maxInitiativeItems}/${dedup.items.length})`);
      compactSnapshot.initiatives = dedup.items.slice(0, maxInitiativeItems);
    } else {
      compactSnapshot.initiatives = dedup.items;
    }
    prioritizedSections.push('initiatives');
  }

  // Priority 5: High-signal tasks (prioritize blocked/overdue/critical/high first)
  if ('taskSummaries' in snapshotRaw && Array.isArray(snapshotRaw.taskSummaries)) {
    const dedup = deduplicateContextEntries(snapshotRaw.taskSummaries);
    removedDuplicates += dedup.removedCount;
    const rankTask = (t: unknown): number => {
      if (!t || typeof t !== 'object') return 5;
      const rec = t as Record<string, unknown>;
      const status = String(rec.status ?? '').toLowerCase();
      const priority = String(rec.priority ?? '').toLowerCase();
      if (status === 'blocked' || status === 'overdue' || rec.isOverdue === true) return 0;
      if (priority === 'critical') return 1;
      if (priority === 'high') return 2;
      if (status === 'in_progress' || status === 'pending') return 3;
      return 4;
    };
    const sorted = [...dedup.items].sort((a, b) => rankTask(a) - rankTask(b));
    if (sorted.length > maxTaskItems) {
      truncatedSections.push(`taskSummaries (${maxTaskItems}/${sorted.length})`);
      compactSnapshot.taskSummaries = sorted.slice(0, maxTaskItems);
    } else {
      compactSnapshot.taskSummaries = sorted;
    }
    prioritizedSections.push('taskSummaries');
  }

  // Preserve outer wrapper fields (e.g., financeAccessScope, authoritativeKpiInsights, authoritativeRevenueGapSummary)
  const compactContext: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params.context)) {
    if (key === 'snapshot') {
      compactContext.snapshot = compactSnapshot;
    } else if (Array.isArray(value)) {
      const dedup = deduplicateContextEntries(value);
      removedDuplicates += dedup.removedCount;
      compactContext[key] = dedup.items;
    } else {
      compactContext[key] = value;
    }
  }
  if (!('snapshot' in params.context)) {
    Object.assign(compactContext, compactSnapshot);
  }

  // Final bounded size check — trim lower-priority task/initiative arrays before raw slicing
  const measureFormatted = () =>
    JSON.stringify(formatFinancialContextForLLM(compactContext));

  let afterJson = measureFormatted();
  if (afterJson.length > maxChars && Array.isArray(compactSnapshot.taskSummaries)) {
    const kept = (compactSnapshot.taskSummaries as unknown[]).slice(0, 5);
    if (kept.length < (compactSnapshot.taskSummaries as unknown[]).length) {
      truncatedSections.push(
        `taskSummaries_budget_cap (${kept.length}/${(compactSnapshot.taskSummaries as unknown[]).length})`,
      );
      compactSnapshot.taskSummaries = kept;
      afterJson = measureFormatted();
    }
  }
  if (afterJson.length > maxChars && Array.isArray(compactSnapshot.initiatives)) {
    const kept = (compactSnapshot.initiatives as unknown[]).slice(0, 4);
    if (kept.length < (compactSnapshot.initiatives as unknown[]).length) {
      truncatedSections.push(
        `initiatives_budget_cap (${kept.length}/${(compactSnapshot.initiatives as unknown[]).length})`,
      );
      compactSnapshot.initiatives = kept;
      afterJson = measureFormatted();
    }
  }

  const truncated = truncatedSections.length > 0 || afterJson.length > maxChars;
  const truncationNote = truncated
    ? `Context bounded to protect token budget. Prioritized high-signal sections; trimmed: ${
        truncatedSections.length > 0 ? truncatedSections.join(', ') : `payload > ${maxChars} chars`
      }.`
    : null;

  if (truncationNote) {
    compactContext.contextOptimizationDisclosure = {
      truncated: true,
      note: truncationNote,
      prioritizedSections,
    };
  }

  const finalJson = JSON.stringify(formatFinancialContextForLLM(compactContext));
  const estimatedTokensAfter = estimateTokens(finalJson);

  return {
    compactContext,
    prioritizedSections,
    deduplicatedItemsRemoved: removedDuplicates,
    truncated,
    truncationNote,
    estimatedTokensBefore,
    estimatedTokensAfter,
    tokensSaved: Math.max(0, estimatedTokensBefore - estimatedTokensAfter),
  };
}
