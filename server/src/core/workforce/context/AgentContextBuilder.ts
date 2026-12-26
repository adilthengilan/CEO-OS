import type {
  CanonicalDivisionId,
  DivisionFilterScope,
} from '../../../../../shared/domain/models';
import type { CompanyDataRepositories } from '../../../../../shared/repositories/contracts';
import { ForbiddenError } from '../../../utils/errors';
import { buildCompanyContext } from '../../ai/context/CompanyContextBuilder';
import type {
  AgentContextView,
  AgentFinanceAccessScope,
  AgentScopedDivisionSnapshot,
  AgentScopedSnapshot,
  ExecutiveAgentDefinition,
} from '../types/agent';

export interface BuildAgentContextParams {
  readonly agent: ExecutiveAgentDefinition;
  readonly repositories: CompanyDataRepositories;
  readonly organizationId: string;
  readonly callerAuthorizedDivisions: readonly CanonicalDivisionId[];
  readonly requestedDivisionScope: DivisionFilterScope;
  readonly referenceDate?: Date;
  /** Optional pre-fetched company context snapshot for zero-duplication multi-agent briefings. */
  readonly sharedBaseSnapshot?: Awaited<ReturnType<typeof buildCompanyContext>>;
}

const COMMERCIAL_PIPELINE_AGENT_IDS = new Set<ExecutiveAgentDefinition['id']>([
  'ai-cro',
  'ai-cmo',
  'ai-business-setup',
]);

export function resolveAgentFinanceAccessScope(
  agent: ExecutiveAgentDefinition,
): AgentFinanceAccessScope {
  if (agent.id === 'ai-cfo') {
    return 'consolidated';
  }
  if (COMMERCIAL_PIPELINE_AGENT_IDS.has(agent.id)) {
    return 'division_scoped';
  }
  return 'none';
}

function stripRestrictedFinancialData(
  baseSnapshot: Awaited<ReturnType<typeof buildCompanyContext>>,
  agent: ExecutiveAgentDefinition,
  financeScope: AgentFinanceAccessScope,
  effectiveDivisions: readonly CanonicalDivisionId[],
  effectiveScope: DivisionFilterScope,
): AgentScopedSnapshot {
  const allowedDivisionSet = new Set<string>(effectiveDivisions);
  const allowedDepts = new Set<string>(agent.departmentScope);
  const includesCompanyWide = allowedDepts.has('company');

  const divisionMatches = (divId: string): boolean => {
    if (divId === 'shared') return true;
    if (effectiveScope !== 'all') return divId === effectiveScope;
    return allowedDivisionSet.has(divId);
  };

  const scopedDepartments = (
    includesCompanyWide
      ? baseSnapshot.departments
      : baseSnapshot.departments.filter((d) => allowedDepts.has(d.key))
  )
    .filter((d) => divisionMatches(d.divisionId))
    .map((d) => {
      const baseDept = {
        key: d.key,
        name: d.name,
        divisionId: d.divisionId,
        status: d.status,
        headcountHuman: d.headcountHuman,
        configuredAgentCount: d.configuredAgentCount,
      };
      return financeScope === 'consolidated'
        ? { ...baseDept, monthlyBudgetFils: d.monthlyBudgetFils }
        : baseDept;
    });

  const scopedTasks = (
    includesCompanyWide
      ? baseSnapshot.taskSummaries
      : baseSnapshot.taskSummaries.filter((t) => allowedDepts.has(t.departmentKey))
  ).filter((t) => divisionMatches(t.divisionId));

  const scopedInitiatives = (
    includesCompanyWide
      ? baseSnapshot.initiatives
      : baseSnapshot.initiatives.filter(
          (i) => i.departmentKey === 'company' || allowedDepts.has(i.departmentKey),
        )
  ).filter((i) => divisionMatches(i.divisionId));

  const matchingDivisions = baseSnapshot.divisions.filter((div) =>
    effectiveScope === 'all'
      ? allowedDivisionSet.has(div.divisionId)
      : div.divisionId === effectiveScope,
  );

  if (financeScope === 'consolidated') {
    return {
      ...baseSnapshot,
      divisionScope: effectiveScope,
      divisions: matchingDivisions,
      departments: scopedDepartments,
      taskSummaries: scopedTasks,
      initiatives: scopedInitiatives,
    };
  }

  // Non-CFO agents NEVER receive consolidated group targets or cash-flow ledger totals
  const scopedDivisions: AgentScopedDivisionSnapshot[] = matchingDivisions.map((div) => {
    const operationalDiv = {
      divisionId: div.divisionId,
      name: div.name,
      serviceLines: div.serviceLines,
      activeClientsCount: div.activeClientsCount,
      qualifiedLeadsCount: div.qualifiedLeadsCount,
      openLeadsCount: div.openLeadsCount,
      dealsCount: div.dealsCount,
      activeProjectsCount: div.activeProjectsCount,
      atRiskProjectsCount: div.atRiskProjectsCount,
      pendingTasksCount: div.pendingTasksCount,
      overdueTasksCount: div.overdueTasksCount,
      blockedTasksCount: div.blockedTasksCount,
      isPlanningTargetData: div.isPlanningTargetData,
    };

    if (financeScope === 'division_scoped') {
      if (agent.id === 'ai-cro') {
        // Commercial pipeline lead sees booked deal value only (no invoiced/collected/recognized ledger)
        return {
          ...operationalDiv,
          bookedFils: div.bookedFils,
        };
      }
      // Single-division commercial advisors (ai-cmo: adziink, ai-business-setup: tamkin_express)
      // see only their single authorized division's planning targets & top-line commercial figures
      if (agent.divisionAccess.length === 1 && agent.divisionAccess.includes(div.divisionId)) {
        return {
          ...operationalDiv,
          annualPlanningTargetFils: div.annualPlanningTargetFils,
          monthlyPlanningTargetFils: div.monthlyPlanningTargetFils,
          bookedFils: div.bookedFils,
          recognizedFils: div.recognizedFils,
        };
      }
    }

    return operationalDiv;
  });

  const scopedGoals = baseSnapshot.goals
    .filter((g) => divisionMatches(g.divisionId))
    .map((g) => ({
      id: g.id,
      title: g.title,
      divisionId: g.divisionId,
      horizon: g.horizon,
      status: g.status,
      dueDate: g.dueDate,
      isPlanningTarget: g.isPlanningTarget,
    }));

  return {
    contextTimestamp: baseSnapshot.contextTimestamp,
    organizationId: baseSnapshot.organizationId,
    organizationName: baseSnapshot.organizationName,
    divisionScope: effectiveScope,
    currency: baseSnapshot.currency,
    fiscalYear: baseSnapshot.fiscalYear,
    isDemoData: baseSnapshot.isDemoData,
    isPlanningTargetData: baseSnapshot.isPlanningTargetData,
    divisions: scopedDivisions,
    departments: scopedDepartments,
    operations: baseSnapshot.operations,
    goals: scopedGoals,
    initiatives: scopedInitiatives,
    taskSummaries: scopedTasks,
  };
}

/**
 * Constructs a strictly scoped, PII-minimized, finance-isolated context view
 * for an executive agent. Enforces financial access at the data layer rather
 * than relying solely on a downstream boolean flag.
 */
export async function buildAgentContext(
  params: BuildAgentContextParams,
): Promise<AgentContextView> {
  const {
    agent,
    repositories,
    organizationId,
    callerAuthorizedDivisions,
    requestedDivisionScope,
  } = params;

  const effectiveDivisions = callerAuthorizedDivisions.filter((div) =>
    agent.divisionAccess.includes(div),
  );

  if (effectiveDivisions.length === 0) {
    throw new ForbiddenError(
      `Caller does not share any authorized division with agent "${agent.id}".`,
    );
  }

  let effectiveScope: DivisionFilterScope;
  if (requestedDivisionScope === 'all') {
    effectiveScope =
      effectiveDivisions.length === 1 ? effectiveDivisions[0] : 'all';
  } else {
    if (!effectiveDivisions.includes(requestedDivisionScope)) {
      throw new ForbiddenError(
        `Agent "${agent.name}" (${agent.id}) cannot access division "${requestedDivisionScope}".`,
      );
    }
    effectiveScope = requestedDivisionScope;
  }

  const baseSnapshot =
    params.sharedBaseSnapshot &&
    params.sharedBaseSnapshot.organizationId === organizationId &&
    (params.sharedBaseSnapshot.divisionScope === 'all' ||
      params.sharedBaseSnapshot.divisionScope === effectiveScope)
      ? params.sharedBaseSnapshot
      : await buildCompanyContext({
          repositories,
          organizationId,
          authorizedDivisions: effectiveDivisions,
          divisionScope: effectiveScope,
          referenceDate: params.referenceDate,
        });

  const financeAccessScope = resolveAgentFinanceAccessScope(agent);
  const scopedSnapshot = stripRestrictedFinancialData(
    baseSnapshot,
    agent,
    financeAccessScope,
    effectiveDivisions,
    effectiveScope,
  );

  return {
    contextTimestamp: scopedSnapshot.contextTimestamp,
    organizationId,
    organizationName: scopedSnapshot.organizationName,
    effectiveDivisionScope: effectiveScope,
    allowedDivisions: effectiveDivisions,
    departmentScope: agent.departmentScope,
    isDemoData: true,
    isPlanningTargetData: true,
    snapshot: scopedSnapshot,
    financeAccessScope,
    canAccessConsolidatedFinance: financeAccessScope === 'consolidated',
  };
}
