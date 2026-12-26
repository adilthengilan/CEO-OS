import type {
  CanonicalDivisionId,
  Department,
  DivisionAssignment,
  DivisionFilterScope,
  FilsAmount,
  RevenueStreamKey,
  TaskPriorityEnum,
} from '../../../../../shared/domain/models';

export enum IntelligenceRequestType {
  CompanyOverview = 'company_overview',
  RevenueAnalysis = 'revenue_analysis',
  DivisionAnalysis = 'division_analysis',
  StrategicRecommendations = 'strategic_recommendations',
  GenerateStrategy = 'generate_strategy',
  GenerateTaskPlan = 'generate_task_plan',
  BusinessQuestion = 'business_question',
}

export type IntelligenceExecutionStatus = 'NOT_EXECUTED';
export type IntelligenceMode = 'DEMO_AI' | 'LIVE_AI';

export interface AIResponseUsageMeta {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
  readonly latencyMs?: number;
}

export interface DivisionContextSnapshot {
  readonly divisionId: CanonicalDivisionId;
  readonly name: string;
  readonly serviceLines: readonly string[];
  readonly annualPlanningTargetFils: FilsAmount;
  readonly monthlyPlanningTargetFils: FilsAmount;
  readonly bookedFils: FilsAmount;
  readonly invoicedFils: FilsAmount;
  readonly collectedFils: FilsAmount;
  readonly recognizedFils: FilsAmount;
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

/**
 * Privacy-safe, tenant-isolated company snapshot passed to the AI provider.
 * Intentionally excludes emails, phone numbers, credentials, and raw audit logs.
 */
export interface CompanyContextSnapshot {
  readonly contextTimestamp: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly divisionScope: DivisionFilterScope;
  readonly currency: 'AED';
  readonly fiscalYear: number;
  readonly isDemoData: true;
  readonly isPlanningTargetData: true;
  readonly targets: {
    readonly annualTargetFils: FilsAmount;
    readonly monthlyTargetFils: FilsAmount;
    readonly streamTargets: readonly {
      readonly stream: RevenueStreamKey;
      readonly label: string;
      readonly primaryDivisionId: CanonicalDivisionId;
      readonly annualPlanningTargetFils: FilsAmount;
      readonly monthlyPlanningTargetFils: FilsAmount;
    }[];
  };
  readonly revenue: {
    readonly bookedFils: FilsAmount;
    readonly invoicedFils: FilsAmount;
    readonly collectedFils: FilsAmount;
    readonly recognizedFils: FilsAmount;
  };
  readonly divisions: readonly DivisionContextSnapshot[];
  readonly departments: readonly {
    readonly key: Department['key'];
    readonly name: string;
    readonly divisionId: DivisionAssignment;
    readonly status: Department['status'];
    readonly monthlyBudgetFils: FilsAmount;
    readonly headcountHuman: number;
    readonly configuredAgentCount: number;
  }[];
  readonly operations: {
    readonly activeClientsCount: number;
    readonly leadsCount: number;
    readonly qualifiedLeadsCount: number;
    readonly dealsCount: number;
    readonly activeProjectsCount: number;
    readonly atRiskProjectsCount: number;
    readonly pendingTasksCount: number;
    readonly overdueTasksCount: number;
    readonly blockedTasksCount: number;
    readonly completedTasksCount: number;
    readonly pendingApprovalsCount: number;
  };
  readonly goals: readonly {
    readonly id: string;
    readonly title: string;
    readonly divisionId: DivisionAssignment;
    readonly horizon: string;
    readonly status: string;
    readonly targetValueFils?: FilsAmount;
    readonly currentValueFils?: FilsAmount;
    readonly dueDate: string;
    readonly isPlanningTarget: boolean;
  }[];
  readonly initiatives: readonly {
    readonly id: string;
    readonly title: string;
    readonly divisionId: DivisionAssignment;
    readonly departmentKey: string;
    readonly status: string;
    readonly progressPct: number;
    readonly targetDate: string;
  }[];
  readonly taskSummaries: readonly {
    readonly id: string;
    readonly title: string;
    readonly divisionId: DivisionAssignment;
    readonly departmentKey: Department['key'];
    readonly priority: TaskPriorityEnum;
    readonly status: string;
    readonly deadline: string;
    readonly isOverdue: boolean;
  }[];
}

export interface RevenueGapReport {
  readonly scope: DivisionFilterScope;
  readonly annualTargetFils: FilsAmount;
  readonly monthlyTargetFils: FilsAmount;
  readonly currentBookedFils: FilsAmount;
  readonly currentInvoicedFils: FilsAmount;
  readonly currentCollectedFils: FilsAmount;
  readonly currentRecognizedFils: FilsAmount;
  readonly remainingAnnualTargetFils: FilsAmount;
  readonly monthlyTargetGapFils: FilsAmount;
  readonly elapsedMonthsBaseline: number;
  readonly remainingMonthsBaseline: number;
  readonly requiredMonthlyRunRateFils: FilsAmount;
  readonly requiredGrowthPctBps: number;
  readonly bookedToInvoicedGapFils: FilsAmount;
  readonly invoicedToCollectedGapFils: FilsAmount;
  readonly collectedToRecognizedGapFils: FilsAmount;
  readonly divisionContribution: readonly {
    readonly divisionId: CanonicalDivisionId;
    readonly divisionName: string;
    readonly planningTargetFils: FilsAmount;
    readonly recognizedFils: FilsAmount;
    readonly remainingTargetFils: FilsAmount;
    readonly attainmentBps: number;
    readonly shareOfRecognizedBps: number;
    readonly isUnderperforming: boolean;
  }[];
}

export interface PerformanceFinding {
  readonly id: string;
  readonly category: 'revenue' | 'division' | 'sales' | 'marketing' | 'operations' | 'goals';
  readonly severity: 'critical' | 'warning' | 'info' | 'positive';
  readonly divisionId: DivisionAssignment;
  readonly title: string;
  readonly detail: string;
  readonly basis: 'measured_demo_record' | 'planning_assumption';
}

export interface StrategicRecommendationItem {
  readonly id: string;
  readonly title: string;
  readonly area:
    | 'uae_company_setup'
    | 'digital_marketing'
    | 'technology_sales'
    | 'client_retention_upsell'
    | 'sales_pipeline'
    | 'operations';
  readonly divisionId: DivisionAssignment;
  readonly departmentKey: Department['key'];
  readonly priority: TaskPriorityEnum;
  readonly rationale: string;
  readonly expectedImpactSummary: string;
  readonly estimatedUpsideFils: FilsAmount;
  readonly evidenceRefs: readonly string[];
  readonly executionStatus: IntelligenceExecutionStatus;
}

export interface ProposedStrategy {
  readonly id: string;
  readonly title: string;
  readonly businessProblem: string;
  readonly strategicObjective: string;
  readonly divisionId: DivisionAssignment;
  readonly departmentKey: Department['key'];
  readonly expectedBusinessImpact: string;
  readonly priority: TaskPriorityEnum;
  readonly supportingEvidence: readonly string[];
  readonly assumptions: readonly string[];
  readonly risks: readonly string[];
  readonly suggestedKpis: readonly string[];
  readonly successCriteria: readonly string[];
  readonly proposedMilestones: readonly {
    readonly milestone: string;
    readonly targetWindow: string;
  }[];
  readonly estimatedTimeline: string;
  readonly executionStatus: IntelligenceExecutionStatus;
}

export interface ProposedTask {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly divisionId: DivisionAssignment;
  readonly departmentKey: Department['key'];
  readonly suggestedRole: string;
  readonly priority: TaskPriorityEnum;
  readonly estimatedEffort: string;
  readonly dueDateSuggestion: string;
  readonly dependencies: readonly string[];
  readonly expectedOutcome: string;
  readonly successCriteria: string;
  readonly executionStatus: IntelligenceExecutionStatus;
}

export interface GoalPlanSuggestion {
  readonly id: string;
  readonly title: string;
  readonly divisionId: DivisionAssignment;
  readonly horizon: 'monthly' | 'quarterly' | 'division';
  readonly targetValueFils: FilsAmount;
  readonly rationale: string;
  readonly isPlanningAssumption: true;
}

export interface IntelligenceRequestInput {
  readonly requestId: string;
  readonly requestType: IntelligenceRequestType;
  readonly prompt: string;
  readonly divisionScope: DivisionFilterScope;
  readonly departmentId?: string;
}

export interface IntelligenceResponsePayload {
  readonly requestId: string;
  readonly requestType: IntelligenceRequestType;
  readonly provider: string;
  readonly mode: IntelligenceMode;
  readonly disclaimer: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionFilterScope;
  readonly generatedAt: string;
  readonly contextTimestamp: string;
  readonly executiveSummary: string;
  readonly revenueGap: RevenueGapReport;
  readonly findings: readonly PerformanceFinding[];
  readonly recommendations: readonly StrategicRecommendationItem[];
  readonly proposedStrategies: readonly ProposedStrategy[];
  readonly proposedTasks: readonly ProposedTask[];
  readonly suggestedGoals: readonly GoalPlanSuggestion[];
  readonly evidence: readonly string[];
  readonly assumptions: readonly string[];
  readonly risks: readonly string[];
  readonly approvalRequired: true;
  readonly executionEnabled?: false;
  readonly executionStatus: IntelligenceExecutionStatus;
  readonly model?: string;
  readonly fallbackUsed?: boolean;
  readonly usage?: AIResponseUsageMeta;
}
