import type {
  Agent,
  Approval,
  Client,
  CompanyGoal,
  ConsolidatedRevenueBreakdown,
  Deal,
  Decision,
  Department,
  Division,
  DivisionFilterScope,
  KPIRecord,
  Lead,
  Organization,
  Task,
} from '../../../shared/domain/models';
import type {
  CreateGoalDemoInput,
  CreateTaskDemoInput,
  UpdateGoalDemoInput,
  UpdateTaskDemoInput,
} from '../../../shared/repositories/contracts';
import { apiRequest } from './client';

export interface DemoListEnvelope<T> {
  mode: 'DEMO_MODE';
  persistent: false;
  resource: string;
  organizationId: string;
  divisionScope: DivisionFilterScope;
  count: number;
  data: T[];
}

export interface DemoItemEnvelope<T> {
  mode: 'DEMO_MODE';
  persistent: false;
  message?: string;
  note?: string;
  data: T;
}

export interface DataQueryFilters {
  divisionId?: DivisionFilterScope;
  status?: string;
  fromDate?: string;
  toDate?: string;
}

function buildQueryString(filters?: DataQueryFilters): string {
  if (!filters) return '';
  const params = new URLSearchParams();
  if (filters.divisionId) params.set('divisionId', filters.divisionId);
  if (filters.status) params.set('status', filters.status);
  if (filters.fromDate) params.set('fromDate', filters.fromDate);
  if (filters.toDate) params.set('toDate', filters.toDate);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

async function fetchList<T>(
  path: string,
  filters?: DataQueryFilters,
): Promise<DemoListEnvelope<T>> {
  const res = await apiRequest<DemoListEnvelope<T>>(`${path}${buildQueryString(filters)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${path} (HTTP ${res.status})`);
  }
  return res.data;
}

export const companyDataApi = {
  getOrganizations: (filters?: DataQueryFilters) =>
    fetchList<Organization>('/api/organizations', filters),
  getDivisions: (filters?: DataQueryFilters) => fetchList<Division>('/api/divisions', filters),
  getDepartments: (filters?: DataQueryFilters) =>
    fetchList<Department>('/api/departments', filters),
  getAgents: (filters?: DataQueryFilters) => fetchList<Agent>('/api/agents', filters),
  getGoals: (filters?: DataQueryFilters) => fetchList<CompanyGoal>('/api/goals', filters),
  getTasks: (filters?: DataQueryFilters) => fetchList<Task>('/api/tasks', filters),
  getClients: (filters?: DataQueryFilters) => fetchList<Client>('/api/clients', filters),
  getLeads: (filters?: DataQueryFilters) => fetchList<Lead>('/api/leads', filters),
  getDeals: (filters?: DataQueryFilters) => fetchList<Deal>('/api/deals', filters),
  getApprovals: (filters?: DataQueryFilters) => fetchList<Approval>('/api/approvals', filters),
  getDecisions: (filters?: DataQueryFilters) => fetchList<Decision>('/api/decisions', filters),
  getKpis: (filters?: DataQueryFilters) => fetchList<KPIRecord>('/api/kpis', filters),

  async getRevenueSummary(
    divisionScope: DivisionFilterScope,
  ): Promise<DemoItemEnvelope<ConsolidatedRevenueBreakdown>> {
    const res = await apiRequest<DemoItemEnvelope<ConsolidatedRevenueBreakdown>>(
      `/api/revenue/summary${buildQueryString({ divisionId: divisionScope })}`,
    );
    if (!res.ok) {
      throw new Error(`Failed to load revenue summary (HTTP ${res.status})`);
    }
    return res.data;
  },

  async createTaskDemo(input: CreateTaskDemoInput): Promise<DemoItemEnvelope<Task>> {
    const res = await apiRequest<DemoItemEnvelope<Task>>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(`Failed to create demo task (HTTP ${res.status})`);
    }
    return res.data;
  },

  async updateTaskDemo(
    id: string,
    patch: UpdateTaskDemoInput,
  ): Promise<DemoItemEnvelope<Task>> {
    const res = await apiRequest<DemoItemEnvelope<Task>>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      throw new Error(`Failed to update demo task (HTTP ${res.status})`);
    }
    return res.data;
  },

  async createGoalDemo(input: CreateGoalDemoInput): Promise<DemoItemEnvelope<CompanyGoal>> {
    const res = await apiRequest<DemoItemEnvelope<CompanyGoal>>('/api/goals', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(`Failed to create demo goal (HTTP ${res.status})`);
    }
    return res.data;
  },

  async updateGoalDemo(
    id: string,
    patch: UpdateGoalDemoInput,
  ): Promise<DemoItemEnvelope<CompanyGoal>> {
    const res = await apiRequest<DemoItemEnvelope<CompanyGoal>>(
      `/api/goals/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
    if (!res.ok) {
      throw new Error(`Failed to update demo goal (HTTP ${res.status})`);
    }
    return res.data;
  },
};
