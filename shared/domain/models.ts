/**
 * Shared Core Domain Models — CEO OS Phase 3
 *
 * Strict TypeScript models and enums shared across frontend and backend.
 * Zero external database dependencies. Zero `any` types.
 */

export enum DivisionKey {
  Adziink = 'adziink',
  TamkinExpress = 'tamkin_express',
}

export enum RecordStatus {
  Active = 'active',
  Inactive = 'inactive',
  Draft = 'draft',
  Archived = 'archived',
}

export enum UserRoleEnum {
  Owner = 'owner',
  Ceo = 'ceo',
  DepartmentLead = 'department_lead',
  Manager = 'manager',
  Employee = 'employee',
  Analyst = 'analyst',
}

export enum AgentKind {
  AI = 'ai',
  Human = 'human',
}

export enum AgentLifecycleStatus {
  Configured = 'configured',
  Standby = 'standby',
  Paused = 'paused',
  ActiveHuman = 'active_human',
  Draft = 'draft',
}

export enum GoalHorizonEnum {
  Annual = 'annual',
  Quarterly = 'quarterly',
  Monthly = 'monthly',
  Division = 'division',
  Department = 'department',
}

export enum GoalStatusEnum {
  OnTrack = 'on_track',
  AtRisk = 'at_risk',
  Behind = 'behind',
  Completed = 'completed',
}

export enum InitiativeStatus {
  Planned = 'planned',
  Active = 'active',
  Paused = 'paused',
  Completed = 'completed',
}

export enum TaskPriorityEnum {
  Critical = 'critical',
  High = 'high',
  Medium = 'medium',
  Low = 'low',
}

export enum TaskStatusEnum {
  Backlog = 'backlog',
  InProgress = 'in_progress',
  Blocked = 'blocked',
  Review = 'review',
  Done = 'done',
}

export enum VerificationStatusEnum {
  Pending = 'pending',
  AwaitingReview = 'awaiting_review',
  Verified = 'verified',
  Rejected = 'rejected',
}

export enum ClientStatusEnum {
  Active = 'active',
  Onboarding = 'onboarding',
  Renewal = 'renewal',
  Inactive = 'inactive',
}

export enum LeadStatusEnum {
  New = 'new',
  Contacted = 'contacted',
  Qualified = 'qualified',
  Disqualified = 'disqualified',
}

export enum DealStageEnum {
  Discovery = 'discovery',
  Proposal = 'proposal',
  Negotiation = 'negotiation',
  ClosedWon = 'closed_won',
  ClosedLost = 'closed_lost',
}

export enum ProjectDeliveryStatus {
  OnTrack = 'on_track',
  AtRisk = 'at_risk',
  Delayed = 'delayed',
  Completed = 'completed',
}

export enum ApprovalStatusEnum {
  Pending = 'pending',
  Approved = 'approved',
  Rejected = 'rejected',
}

export enum ApprovalCategoryEnum {
  Budget = 'budget',
  Strategy = 'strategy',
  AgentConfig = 'agent_config',
  ClientProposal = 'client_proposal',
  TaskVerification = 'task_verification',
  FinancialAdjustment = 'financial_adjustment',
  ExternalAction = 'external_action',
}

export enum DecisionStatusEnum {
  Active = 'active',
  Superseded = 'superseded',
  Archived = 'archived',
}

export enum RevenueStreamKey {
  BusinessSetup = 'business_setup',
  Marketing = 'marketing',
  Technology = 'technology',
}

export enum RevenueRecognitionStage {
  Booked = 'booked',
  Invoiced = 'invoiced',
  Collected = 'collected',
  Recognized = 'recognized',
}

export enum KPICategory {
  Revenue = 'revenue',
  Pipeline = 'pipeline',
  Operations = 'operations',
  Delivery = 'delivery',
  Margin = 'margin',
}

export type CanonicalDivisionId = 'adziink' | 'tamkin_express';
export type DivisionAssignment = CanonicalDivisionId | 'shared';
export type DivisionFilterScope = 'all' | CanonicalDivisionId;

/** Integer amount in UAE fils (1 AED = 100 fils). Never store floating-point AED. */
export type FilsAmount = number & { readonly __brand: 'AEDFils' };

export type DataOrigin = 'demo_seed' | 'demo_runtime';

export interface BaseEntity<TStatus extends string = string> {
  readonly id: string;
  readonly organizationId: string;
  readonly divisionId: DivisionAssignment;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly status: TStatus;
  readonly dataOrigin: DataOrigin;
}

/** 1. Organization */
export interface Organization extends BaseEntity<RecordStatus> {
  readonly name: string;
  readonly legalName: string;
  readonly currency: 'AED';
  readonly fiscalYear: number;
  readonly annualRevenueTargetFils: FilsAmount;
  readonly monthlyRevenueTargetFils: FilsAmount;
  readonly divisionIds: readonly CanonicalDivisionId[];
}

/** 2. Division */
export interface Division extends BaseEntity<RecordStatus> {
  readonly divisionId: CanonicalDivisionId;
  readonly name: string;
  readonly tagline: string;
  readonly serviceLines: readonly string[];
  readonly annualPlanningTargetFils: FilsAmount;
  readonly monthlyPlanningTargetFils: FilsAmount;
  readonly isPlanningTarget: true;
}

/** 3. Department */
export interface Department extends BaseEntity<'on_track' | 'at_risk' | 'behind'> {
  readonly key: 'sales' | 'marketing' | 'operations' | 'finance' | 'technology';
  readonly name: string;
  readonly mandate: string;
  readonly leadUserId: string;
  readonly leadName: string;
  readonly monthlyBudgetFils: FilsAmount;
  readonly headcountHuman: number;
  readonly configuredAgentCount: number;
}

/** 4. User */
export interface User extends BaseEntity<RecordStatus> {
  readonly displayName: string;
  readonly email: string;
  readonly role: UserRoleEnum;
  readonly allowedDivisions: readonly CanonicalDivisionId[];
  readonly title: string;
}

/** 5. Employee */
export interface Employee extends BaseEntity<RecordStatus> {
  readonly userId?: string;
  readonly fullName: string;
  readonly roleTitle: string;
  readonly departmentKey: Department['key'];
  readonly employmentType: 'full_time' | 'contractor' | 'advisor';
}

/** 6. Agent */
export interface Agent extends BaseEntity<AgentLifecycleStatus> {
  readonly name: string;
  readonly kind: AgentKind;
  readonly roleTitle: string;
  readonly departmentKey: Department['key'];
  readonly roleDescription: string;
  readonly capabilities: readonly string[];
  readonly autonomyTier: 'manual_approval' | 'draft_only' | 'human_led';
  readonly executionEnabled: false;
  readonly modelSlot: string;
}

/** 7. CompanyGoal */
export interface CompanyGoal extends BaseEntity<GoalStatusEnum> {
  readonly title: string;
  readonly description: string;
  readonly horizon: GoalHorizonEnum;
  readonly departmentKey: Department['key'] | 'company';
  readonly targetValueFils?: FilsAmount;
  readonly currentValueFils?: FilsAmount;
  readonly targetNumeric?: number;
  readonly currentNumeric?: number;
  readonly unit: 'AED' | '%' | 'count';
  readonly dueDate: string;
  readonly ownerName: string;
  readonly parentGoalId?: string;
  readonly isPlanningTarget: boolean;
}

/** 8. StrategicInitiative */
export interface StrategicInitiative extends BaseEntity<InitiativeStatus> {
  readonly title: string;
  readonly description: string;
  readonly linkedGoalId: string;
  readonly departmentKey: Department['key'] | 'company';
  readonly ownerName: string;
  readonly targetDate: string;
  readonly progressPct: number;
}

/** 9. Task */
export interface Task extends BaseEntity<TaskStatusEnum> {
  readonly title: string;
  readonly description: string;
  readonly departmentKey: Department['key'];
  readonly assigneeId: string;
  readonly assigneeName: string;
  readonly assigneeKind: AgentKind;
  readonly priority: TaskPriorityEnum;
  readonly deadline: string;
  readonly expectedOutput: string;
  readonly dependencies: readonly string[];
  readonly verificationStatus: VerificationStatusEnum;
  readonly verifiedBy?: string;
  readonly sourceGoalId?: string;
}

/** 10. Client */
export interface Client extends BaseEntity<ClientStatusEnum> {
  readonly clientName: string;
  readonly emirate: string;
  readonly serviceLine: string;
  readonly accountLead: string;
  readonly contractValueFils: FilsAmount;
}

/** 11. Lead */
export interface Lead extends BaseEntity<LeadStatusEnum> {
  readonly contactName: string;
  readonly company: string;
  readonly source: string;
  readonly estimatedValueFils: FilsAmount;
  readonly ownerName: string;
  readonly revenueStream: RevenueStreamKey;
}

/** 12. Deal */
export interface Deal extends BaseEntity<DealStageEnum> {
  readonly title: string;
  readonly company: string;
  readonly revenueStream: RevenueStreamKey;
  readonly ownerName: string;
  readonly billingType: 'one_time' | 'retainer' | 'milestone';
  readonly bookedFils: FilsAmount;
  readonly invoicedFils: FilsAmount;
  readonly collectedFils: FilsAmount;
  readonly recognizedFils: FilsAmount;
  readonly expectedOrClosedDate: string;
}

/** 13. Project */
export interface Project extends BaseEntity<ProjectDeliveryStatus> {
  readonly projectName: string;
  readonly clientId?: string;
  readonly clientName: string;
  readonly departmentKey: Department['key'];
  readonly ownerName: string;
  readonly progressPct: number;
  readonly dueDate: string;
  readonly milestoneSummary: string;
}

/** 14. Approval */
export interface Approval extends BaseEntity<ApprovalStatusEnum> {
  readonly title: string;
  readonly category: ApprovalCategoryEnum;
  readonly departmentKey: Department['key'];
  readonly requestedBy: string;
  readonly summary: string;
  readonly amountFils?: FilsAmount;
  readonly reviewedBy?: string;
  readonly reviewedAt?: string;
  readonly reviewNote?: string;
}

/** 15. Decision */
export interface Decision extends BaseEntity<DecisionStatusEnum> {
  readonly title: string;
  readonly rationale: string;
  readonly departmentKey: Department['key'] | 'company';
  readonly impactSummary: string;
  readonly decidedBy: string;
  readonly decidedAt: string;
}

/** 16. AuditEvent */
export interface AuditEvent extends BaseEntity<'recorded' | 'blocked_phase_gate' | 'denied'> {
  readonly actorId: string;
  readonly actorName: string;
  readonly actorRole: UserRoleEnum;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly detail: string;
}

/** 17. KPIRecord */
export interface KPIRecord extends BaseEntity<RecordStatus> {
  readonly key: string;
  readonly label: string;
  readonly category: KPICategory;
  readonly period: string; // e.g. '2026-09' or '2026-FY'
  readonly unit: 'AED' | '%' | 'count';
  readonly valueFils?: FilsAmount;
  readonly targetFils?: FilsAmount;
  readonly numericValue?: number;
  readonly numericTarget?: number;
  readonly revenueStage?: RevenueRecognitionStage;
  readonly isPlanningTarget: boolean;
}

export interface RevenueStreamTarget {
  readonly stream: RevenueStreamKey;
  readonly label: string;
  readonly primaryDivisionId: CanonicalDivisionId;
  readonly annualPlanningTargetFils: FilsAmount;
  readonly monthlyPlanningTargetFils: FilsAmount;
  readonly isPlanningTarget: true;
}

export interface ConsolidatedRevenueBreakdown {
  readonly organizationId: string;
  readonly scope: DivisionFilterScope;
  readonly isPlanningTargetData: true;
  readonly currency: 'AED';
  readonly annualTargetFils: FilsAmount;
  readonly monthlyTargetFils: FilsAmount;
  readonly streamTargets: readonly RevenueStreamTarget[];
  readonly totals: {
    readonly bookedFils: FilsAmount;
    readonly invoicedFils: FilsAmount;
    readonly collectedFils: FilsAmount;
    readonly recognizedFils: FilsAmount;
  };
  readonly byDivision: readonly {
    readonly divisionId: CanonicalDivisionId;
    readonly divisionName: string;
    readonly bookedFils: FilsAmount;
    readonly invoicedFils: FilsAmount;
    readonly collectedFils: FilsAmount;
    readonly recognizedFils: FilsAmount;
    readonly planningTargetFils: FilsAmount;
  }[];
}
