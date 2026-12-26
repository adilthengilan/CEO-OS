import type {
  Agent,
  Approval,
  AuditEvent,
  CanonicalDivisionId,
  Client,
  CompanyGoal,
  Deal,
  Decision,
  Department,
  Division,
  DivisionFilterScope,
  Employee,
  KPIRecord,
  Lead,
  Organization,
  Project,
  StrategicInitiative,
  Task,
  User,
} from '../domain/models';

export interface RepositoryQueryContext {
  readonly organizationId: string;
  readonly authorizedDivisions: readonly CanonicalDivisionId[];
  readonly divisionScope?: DivisionFilterScope;
  readonly status?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
}

export interface CreateTaskDemoInput {
  readonly title: string;
  readonly description?: string;
  readonly divisionId: CanonicalDivisionId | 'shared';
  readonly departmentKey: Department['key'];
  readonly assigneeId?: string;
  readonly assigneeName: string;
  readonly assigneeKind?: Agent['kind'];
  readonly priority: Task['priority'];
  readonly deadline: string;
  readonly expectedOutput?: string;
  readonly sourceGoalId?: string;
}

export interface UpdateTaskDemoInput {
  readonly title?: string;
  readonly description?: string;
  readonly divisionId?: CanonicalDivisionId | 'shared';
  readonly departmentKey?: Department['key'];
  readonly assigneeId?: string;
  readonly assigneeName?: string;
  readonly priority?: Task['priority'];
  readonly status?: Task['status'];
  readonly deadline?: string;
  readonly expectedOutput?: string;
  readonly verificationStatus?: Task['verificationStatus'];
}

export interface CreateGoalDemoInput {
  readonly title: string;
  readonly description?: string;
  readonly divisionId: CanonicalDivisionId | 'shared';
  readonly horizon: CompanyGoal['horizon'];
  readonly departmentKey: Department['key'] | 'company';
  readonly targetValueAed?: number;
  readonly currentValueAed?: number;
  readonly targetNumeric?: number;
  readonly currentNumeric?: number;
  readonly unit: CompanyGoal['unit'];
  readonly dueDate: string;
  readonly ownerName: string;
}

export interface UpdateGoalDemoInput {
  readonly title?: string;
  readonly description?: string;
  readonly status?: CompanyGoal['status'];
  readonly targetValueAed?: number;
  readonly currentValueAed?: number;
  readonly targetNumeric?: number;
  readonly currentNumeric?: number;
  readonly dueDate?: string;
}

/** 12 Replaceable Repository Interfaces (Phase 3) */

export interface OrganizationRepository {
  list(ctx: RepositoryQueryContext): Promise<Organization[]>;
  getById(id: string, ctx: RepositoryQueryContext): Promise<Organization | null>;
}

export interface DivisionRepository {
  list(ctx: RepositoryQueryContext): Promise<Division[]>;
}

export interface DepartmentRepository {
  list(ctx: RepositoryQueryContext): Promise<Department[]>;
}

export interface AgentRepository {
  list(ctx: RepositoryQueryContext): Promise<Agent[]>;
}

export interface GoalRepository {
  list(ctx: RepositoryQueryContext): Promise<CompanyGoal[]>;
  createDemo(input: CreateGoalDemoInput, ctx: RepositoryQueryContext, actorId: string): Promise<CompanyGoal>;
  updateDemo(
    id: string,
    patch: UpdateGoalDemoInput,
    ctx: RepositoryQueryContext,
  ): Promise<CompanyGoal | null>;
}

export interface TaskRepository {
  list(ctx: RepositoryQueryContext): Promise<Task[]>;
  createDemo(input: CreateTaskDemoInput, ctx: RepositoryQueryContext, actorId: string): Promise<Task>;
  updateDemo(
    id: string,
    patch: UpdateTaskDemoInput,
    ctx: RepositoryQueryContext,
  ): Promise<Task | null>;
}

export interface ClientRepository {
  list(ctx: RepositoryQueryContext): Promise<Client[]>;
}

export interface LeadRepository {
  list(ctx: RepositoryQueryContext): Promise<Lead[]>;
}

export interface DealRepository {
  list(ctx: RepositoryQueryContext): Promise<Deal[]>;
}

export interface ApprovalRepository {
  list(ctx: RepositoryQueryContext): Promise<Approval[]>;
}

export interface DecisionRepository {
  list(ctx: RepositoryQueryContext): Promise<Decision[]>;
}

export interface KPIRepository {
  list(ctx: RepositoryQueryContext): Promise<KPIRecord[]>;
}

export interface CompanyDataRepositories {
  readonly organizations: OrganizationRepository;
  readonly divisions: DivisionRepository;
  readonly departments: DepartmentRepository;
  readonly agents: AgentRepository;
  readonly goals: GoalRepository;
  readonly tasks: TaskRepository;
  readonly clients: ClientRepository;
  readonly leads: LeadRepository;
  readonly deals: DealRepository;
  readonly approvals: ApprovalRepository;
  readonly decisions: DecisionRepository;
  readonly kpis: KPIRepository;
  readonly listSupporting: {
    users(ctx: RepositoryQueryContext): Promise<User[]>;
    employees(ctx: RepositoryQueryContext): Promise<Employee[]>;
    initiatives(ctx: RepositoryQueryContext): Promise<StrategicInitiative[]>;
    projects(ctx: RepositoryQueryContext): Promise<Project[]>;
    auditEvents(ctx: RepositoryQueryContext): Promise<AuditEvent[]>;
  };
}
