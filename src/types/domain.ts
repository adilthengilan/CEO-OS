export type NavSectionId =
  | 'command-center'
  | 'intelligence'
  | 'workforce'
  | 'departments'
  | 'tasks'
  | 'goals'
  | 'sales'
  | 'clients'
  | 'finance'
  | 'knowledge'
  | 'automation'
  | 'approvals'
  | 'audit'
  | 'settings';

export type UserRole =
  | 'owner'
  | 'ceo'
  | 'department_lead'
  | 'manager'
  | 'employee'
  | 'analyst';

export type DivisionId = 'adziink' | 'tamkin_express';
export type DivisionScope = 'all' | DivisionId;

export type DepartmentId =
  | 'sales'
  | 'marketing'
  | 'operations'
  | 'finance'
  | 'technology';

export type AgentType = 'ai' | 'human';
export type AgentStatus = 'configured' | 'standby' | 'paused' | 'active_human' | 'draft';

export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskStatus = 'backlog' | 'in_progress' | 'blocked' | 'review' | 'done';
export type VerificationStatus = 'pending' | 'awaiting_review' | 'verified' | 'rejected';

export type GoalHorizon = 'annual' | 'quarterly' | 'monthly' | 'department';
export type GoalStatus = 'on_track' | 'at_risk' | 'behind' | 'completed';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface DivisionProfile {
  id: DivisionId;
  name: string;
  tagline: string;
  annualTargetAed: number;
  monthlyTargetAed: number;
  primaryServices: string[];
}

export interface WorkspaceProfile {
  organizationId?: string;
  companyName: string;
  ecosystemLabel: string;
  currency: 'AED';
  annualRevenueTarget: number;
  monthlyRevenueTarget: number;
  fiscalYear: number;
  currentRole: UserRole;
  displayName: string;
  displayTitle: string;
  activeDivisionScope: DivisionScope;
  dataMode: 'demo-local';
}

export interface MonthlyRevenuePoint {
  month: string;
  adziinkActualDemoAed: number | null;
  tamkinActualDemoAed: number | null;
  adziinkTargetAed: number;
  tamkinTargetAed: number;
}

export interface Department {
  id: DepartmentId;
  name: string;
  mandate: string;
  leadName: string;
  monthlyBudgetAed: number;
  adziinkSpendDemoAed: number;
  tamkinSpendDemoAed: number;
  headcountHuman: number;
  configuredAgentCount: number;
  healthNote: string;
  status: 'on_track' | 'at_risk' | 'behind';
}

export interface AgentProfile {
  id: string;
  name: string;
  type: AgentType;
  roleTitle: string;
  division: DivisionId | 'shared';
  departmentId: DepartmentId;
  status: AgentStatus;
  roleDescription: string;
  capabilities: string[];
  modelSlot: string;
  autonomyTier: 'manual_approval' | 'draft_only' | 'human_led';
  demoKpiLabel: string;
  demoKpiValue: string;
  lastConfiguredAt: string;
  isDemoData: true;
}

export interface ExecutionTask {
  id: string;
  title: string;
  description: string;
  division: DivisionId | 'shared';
  departmentId: DepartmentId;
  assigneeId: string;
  assigneeName: string;
  assigneeType: AgentType;
  priority: TaskPriority;
  status: TaskStatus;
  deadline: string;
  expectedOutput: string;
  dependencies: string[];
  verificationStatus: VerificationStatus;
  verifiedBy?: string;
  sourceRecommendationId?: string;
  createdAt: string;
  updatedAt: string;
  isDemoData: boolean;
}

export interface StrategicGoal {
  id: string;
  title: string;
  description: string;
  division: DivisionId | 'shared';
  horizon: GoalHorizon;
  departmentId: DepartmentId | 'company';
  targetValue: number;
  currentValue: number;
  unit: 'AED' | '%' | 'count';
  dueDate: string;
  ownerName: string;
  status: GoalStatus;
  parentGoalId?: string;
  isDemoData: boolean;
}

export interface DecisionRecord {
  id: string;
  title: string;
  rationale: string;
  division: DivisionId | 'shared';
  departmentId: DepartmentId | 'company';
  impactSummary: string;
  decidedBy: string;
  decidedAt: string;
  status: 'active' | 'superseded' | 'archived';
}

export interface StrategyRecommendation {
  id: string;
  title: string;
  division: DivisionId | 'shared';
  departmentId: DepartmentId;
  estimatedRevenueImpactAed: number;
  rationale: string;
  suggestedOutput: string;
  priority: TaskPriority;
  status: 'recommended' | 'converted' | 'dismissed';
  convertedTaskId?: string;
  createdAt: string;
}

export interface ExecutedActionRecord {
  id: string;
  title: string;
  division: DivisionId | 'shared';
  departmentId: DepartmentId | 'company';
  executedBy: string;
  executedType: 'human' | 'system_rule';
  executedAt: string;
  outcome: string;
  linkedReferenceId?: string;
}

export interface ApprovalItem {
  id: string;
  title: string;
  division: DivisionId | 'shared';
  category: 'budget' | 'strategy' | 'agent_config' | 'client_proposal' | 'task_verification';
  departmentId: DepartmentId;
  requestedBy: string;
  requestedAt: string;
  summary: string;
  amountAed?: number;
  status: ApprovalStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: UserRole;
  division: DivisionId | 'shared';
  action: string;
  entityType: string;
  entityId: string;
  detail: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  division: DivisionId | 'shared';
  category: 'playbook' | 'policy' | 'procedure' | 'financial';
  updatedAt: string;
  summary: string;
  content: string;
}

export interface BusinessAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  division: DivisionId | 'shared';
  title: string;
  detail: string;
  departmentId: DepartmentId | 'company';
  targetSection: NavSectionId;
  createdAt: string;
}

export interface LeadRecord {
  id: string;
  name: string;
  company: string;
  division: DivisionId;
  source: string;
  estimatedValueAed: number;
  status: 'new' | 'contacted' | 'qualified' | 'disqualified';
  owner: string;
  createdAt: string;
}

export interface OpportunityRecord {
  id: string;
  title: string;
  company: string;
  division: DivisionId;
  stage: 'discovery' | 'proposal' | 'negotiation' | 'committed';
  valueAed: number;
  probabilityPct: number;
  expectedClose: string;
  owner: string;
}

export interface DealRecord {
  id: string;
  title: string;
  company: string;
  division: DivisionId;
  closedValueAed: number;
  billingType: 'one_time' | 'retainer' | 'milestone';
  closedDate: string;
  owner: string;
}

export interface ClientRecord {
  id: string;
  clientName: string;
  division: DivisionId;
  emirate: string;
  serviceLine: string;
  contractValueDemoAed: number;
  status: 'active' | 'onboarding' | 'renewal';
  accountLead: string;
}

export interface ProjectRecord {
  id: string;
  projectName: string;
  clientName: string;
  division: DivisionId;
  departmentId: DepartmentId;
  owner: string;
  deliveryStatus: 'on_track' | 'at_risk' | 'delayed' | 'completed';
  progressPct: number;
  dueDate: string;
  milestoneSummary: string;
}

export interface ExpenseRecord {
  id: string;
  label: string;
  division: DivisionId | 'shared';
  departmentId: DepartmentId;
  category: 'payroll' | 'software' | 'marketing' | 'government_fees' | 'operations';
  amountAed: number;
  month: string;
  status: 'recorded' | 'pending_review';
}

export interface CashFlowPoint {
  month: string;
  adziinkInflowAed: number;
  adziinkOutflowAed: number;
  tamkinInflowAed: number;
  tamkinOutflowAed: number;
}

export interface AutomationWorkflow {
  id: string;
  name: string;
  division: DivisionId | 'shared';
  departmentId: DepartmentId;
  trigger: string;
  status: 'blueprint' | 'paused_no_backend' | 'awaiting_approval_setup';
  safetyGate: string;
  lastRun: string;
  description: string;
}

export interface AutomationExecutionLog {
  id: string;
  workflowId: string;
  workflowName: string;
  division: DivisionId | 'shared';
  timestamp: string;
  status: 'not_executed_demo' | 'dry_run_spec';
  summary: string;
}

export interface WorkspaceState {
  version: number;
  profile: WorkspaceProfile;
  divisions: DivisionProfile[];
  monthlyRevenue: MonthlyRevenuePoint[];
  departments: Department[];
  agents: AgentProfile[];
  tasks: ExecutionTask[];
  goals: StrategicGoal[];
  decisions: DecisionRecord[];
  recommendations: StrategyRecommendation[];
  executedActions: ExecutedActionRecord[];
  approvals: ApprovalItem[];
  auditLog: AuditEntry[];
  knowledgeDocs: KnowledgeDoc[];
  alerts: BusinessAlert[];
  leads: LeadRecord[];
  opportunities: OpportunityRecord[];
  deals: DealRecord[];
  clients: ClientRecord[];
  projects: ProjectRecord[];
  expenses: ExpenseRecord[];
  cashFlow: CashFlowPoint[];
  workflows: AutomationWorkflow[];
  executionHistory: AutomationExecutionLog[];
}

export interface BackendHealthStatus {
  status: string;
  service: string;
  phase: string;
  timestamp: string;
  environment: string;
  organizationId?: string;
  capabilities: {
    aiOrchestrationKeyPresent: boolean;
    autonomousExecutionEnabled: boolean;
    firestoreConfigured: boolean;
    authProviderConfigured?: boolean;
    firebaseProjectIdConfigured?: boolean;
    localDevAuthEnabled?: boolean;
    authModeLabel?: string;
    persistenceMode: string;
  };
}

export interface IntelligenceRequestResponse {
  status: string;
  receivedPromptLength?: number;
  aiKeyConfigured?: boolean;
  message: string;
}
