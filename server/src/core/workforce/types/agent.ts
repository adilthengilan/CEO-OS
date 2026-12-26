import type {
  CanonicalDivisionId,
  Department,
  DivisionAssignment,
  DivisionFilterScope,
} from '../../../../../shared/domain/models';
import type {
  CompanyContextSnapshot,
  IntelligenceExecutionStatus,
  IntelligenceMode,
  PerformanceFinding,
  ProposedStrategy,
  ProposedTask,
  StrategicRecommendationItem,
} from '../../ai/types/intelligence';

export type ExecutiveAgentId =
  | 'ai-coo'
  | 'ai-cfo'
  | 'ai-cro'
  | 'ai-cmo'
  | 'ai-cto'
  | 'ai-chro'
  | 'ai-customer-success'
  | 'ai-business-setup';

export type AgentDepartmentScope = readonly (Department['key'] | 'company')[];

export interface AgentKpiDefinition {
  readonly key: string;
  readonly label: string;
  readonly unit: 'AED' | '%' | 'count' | 'days';
  readonly targetDirection: 'higher_is_better' | 'lower_is_better';
  readonly description: string;
}

export interface AgentKpiInsight {
  readonly kpiKey: string;
  readonly label: string;
  readonly currentSummary: string;
  readonly status: 'on_track' | 'at_risk' | 'critical' | 'informational';
  readonly basis: 'measured_demo_record' | 'planning_assumption';
}

export interface ExecutiveAgentDefinition {
  readonly id: ExecutiveAgentId;
  readonly name: string;
  readonly title: string;
  readonly role: string;
  readonly description: string;
  readonly reportingLine: 'CEO';
  readonly divisionAccess: readonly CanonicalDivisionId[];
  readonly defaultDivisionScope: DivisionAssignment;
  readonly departmentScope: AgentDepartmentScope;
  readonly specialistKnowledge: readonly string[];
  readonly responsibilities: readonly string[];
  readonly capabilities: readonly string[];
  readonly limitations: readonly string[];
  readonly kpiDefinitions: readonly AgentKpiDefinition[];
  readonly status: 'planning_ready_demo';
  readonly executionEnabled: false;
  readonly mode: IntelligenceMode;
  readonly executionStatus: IntelligenceExecutionStatus;
  readonly approvalRequired: true;
  readonly providerId: string;
}

export type AgentFinanceAccessScope = 'consolidated' | 'division_scoped' | 'none';

export interface AgentScopedDivisionSnapshot {
  readonly divisionId: CanonicalDivisionId;
  readonly name: string;
  readonly serviceLines: readonly string[];
  readonly annualPlanningTargetFils?: number;
  readonly monthlyPlanningTargetFils?: number;
  readonly bookedFils?: number;
  readonly invoicedFils?: number;
  readonly collectedFils?: number;
  readonly recognizedFils?: number;
  readonly activeClientsCount: number;
  readonly qualifiedLeadsCount: number;
  readonly openLeadsCount: number;
  readonly dealsCount: number;
  readonly activeProjectsCount: number;
  readonly atRiskProjectsCount: number;
  readonly pendingTasksCount: number;
  readonly overdueTasksCount: number;
  readonly blockedTasksCount: number;
  readonly isPlanningTargetData: true;
}

export interface AgentScopedSnapshot {
  readonly contextTimestamp: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly divisionScope: DivisionFilterScope;
  readonly currency: 'AED';
  readonly fiscalYear: number;
  readonly isDemoData: true;
  readonly isPlanningTargetData: true;
  readonly targets?: CompanyContextSnapshot['targets'];
  readonly revenue?: CompanyContextSnapshot['revenue'];
  readonly divisions: readonly AgentScopedDivisionSnapshot[];
  readonly departments: readonly {
    readonly key: Department['key'];
    readonly name: string;
    readonly divisionId: DivisionAssignment;
    readonly status: Department['status'];
    readonly monthlyBudgetFils?: number;
    readonly headcountHuman: number;
    readonly configuredAgentCount: number;
  }[];
  readonly operations: CompanyContextSnapshot['operations'];
  readonly goals: readonly {
    readonly id: string;
    readonly title: string;
    readonly divisionId: DivisionAssignment;
    readonly horizon: string;
    readonly status: string;
    readonly targetValueFils?: number;
    readonly currentValueFils?: number;
    readonly dueDate: string;
    readonly isPlanningTarget: boolean;
  }[];
  readonly initiatives: CompanyContextSnapshot['initiatives'];
  readonly taskSummaries: CompanyContextSnapshot['taskSummaries'];
}

export interface AgentContextView {
  readonly contextTimestamp: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly effectiveDivisionScope: DivisionFilterScope;
  readonly allowedDivisions: readonly CanonicalDivisionId[];
  readonly departmentScope: AgentDepartmentScope;
  readonly isDemoData: true;
  readonly isPlanningTargetData: true;
  readonly snapshot: AgentScopedSnapshot;
  readonly financeAccessScope: AgentFinanceAccessScope;
  readonly canAccessConsolidatedFinance: boolean;
}

export interface AgentDependencyNote {
  readonly fromAgentId: ExecutiveAgentId;
  readonly targetDepartment: Department['key'] | 'company';
  readonly description: string;
  readonly priority: 'critical' | 'high' | 'medium' | 'low';
}

export interface AgentConsultationResponse {
  readonly requestId: string;
  readonly agentId: ExecutiveAgentId;
  readonly agentName: string;
  readonly role: string;
  readonly provider: string;
  readonly mode: IntelligenceMode;
  readonly disclaimer: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionFilterScope;
  readonly generatedAt: string;
  readonly contextTimestamp: string;
  readonly executiveSummary: string;
  readonly findings: readonly PerformanceFinding[];
  readonly recommendations: readonly StrategicRecommendationItem[];
  readonly proposedStrategies: readonly ProposedStrategy[];
  readonly proposedTasks: readonly ProposedTask[];
  readonly kpiInsights: readonly AgentKpiInsight[];
  readonly evidence: readonly string[];
  readonly assumptions: readonly string[];
  readonly risks: readonly string[];
  readonly dependencies: readonly AgentDependencyNote[];
  readonly approvalRequired: true;
  readonly executionEnabled?: false;
  readonly executionStatus: IntelligenceExecutionStatus;
  readonly model?: string;
  readonly fallbackUsed?: boolean;
  readonly usage?: {
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly totalTokens?: number;
    readonly latencyMs?: number;
  };
}

export type BriefingAggregateStatus =
  | 'COMPLETED'
  | 'PARTIALLY_COMPLETED'
  | 'RATE_LIMITED'
  | 'FAILED'
  | 'CANCELLED';

export type BriefingAgentExecutionState =
  | 'pending'
  | 'running'
  | 'completed'
  | 'rate_limited'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export interface BriefingAgentStatusEntry {
  readonly agentId: ExecutiveAgentId;
  readonly agentName: string;
  readonly status: BriefingAgentExecutionState;
  readonly provider?: string;
  readonly model?: string;
  readonly latencyMs?: number;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
  readonly estimatedInputTokens?: number;
  readonly errorCategory?: string;
  readonly errorMessage?: string;
  readonly retryAfterMs?: number;
  readonly startedAt?: string;
  readonly completedAt?: string;
}

export interface BriefingTokenOptimizationSummary {
  readonly sharedContextReused: boolean;
  readonly baseContextReads: number;
  readonly naiveContextReadsAvoided: number;
  readonly estimatedTokensBeforeOptimization: number;
  readonly estimatedTokensAfterOptimization: number;
  readonly estimatedTokensSaved: number;
  readonly truncatedAgentsCount: number;
}

export interface BriefingUsageSummary {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedInputTokens: number;
  readonly latencyMs: number;
}

export interface ConsolidatedBriefingResponse {
  readonly requestId: string;
  readonly provider: string;
  readonly mode: IntelligenceMode;
  readonly disclaimer: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionFilterScope;
  readonly generatedAt: string;
  readonly participatingAgentIds: readonly ExecutiveAgentId[];
  readonly skippedAgentIds: readonly { readonly agentId: ExecutiveAgentId; readonly reason: string }[];
  readonly executiveSummary: string;
  readonly crossDepartmentDependencies: readonly AgentDependencyNote[];
  readonly agentReports: readonly AgentConsultationResponse[];
  readonly evidence: readonly string[];
  readonly assumptions: readonly string[];
  readonly risks: readonly string[];
  readonly approvalRequired: true;
  readonly executionEnabled?: false;
  readonly executionStatus: IntelligenceExecutionStatus;
  readonly model?: string;
  readonly fallbackUsed?: boolean;
  readonly briefingStatus?: BriefingAggregateStatus;
  readonly partialResult?: boolean;
  readonly failedAgentIds?: readonly ExecutiveAgentId[];
  readonly rateLimitedAgentIds?: readonly ExecutiveAgentId[];
  readonly cancelledAgentIds?: readonly ExecutiveAgentId[];
  readonly agentStatuses?: readonly BriefingAgentStatusEntry[];
  readonly concurrencyUsed?: number;
  readonly latencyMs?: number;
  readonly usage?: BriefingUsageSummary;
  readonly tokenOptimization?: BriefingTokenOptimizationSummary;
}
