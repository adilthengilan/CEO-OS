import type {
  CanonicalDivisionId,
  DivisionAssignment,
  DivisionFilterScope,
} from '../../../shared/domain/models';
import { apiRequest, ApiClientError, type ApiErrorEnvelope } from './client';
import type {
  AIResponseUsageMeta,
  BrainFinding,
  BrainProposedTask,
  BrainStrategy,
} from './intelligenceApi';

export type ExecutiveAgentId =
  | 'ai-coo'
  | 'ai-cfo'
  | 'ai-cro'
  | 'ai-cmo'
  | 'ai-cto'
  | 'ai-chro'
  | 'ai-customer-success'
  | 'ai-business-setup';

export interface ExecutiveAgentKpiDefinition {
  key: string;
  label: string;
  unit: 'AED' | '%' | 'count' | 'days';
  targetDirection: 'higher_is_better' | 'lower_is_better';
  description: string;
}

export interface ExecutiveAgentKpiInsight {
  kpiKey: string;
  label: string;
  currentSummary: string;
  status: 'on_track' | 'at_risk' | 'critical' | 'informational';
  basis: 'measured_demo_record' | 'planning_assumption';
}

export interface ExecutiveAgentDefinition {
  id: ExecutiveAgentId;
  name: string;
  title: string;
  role: string;
  description: string;
  reportingLine: 'CEO';
  divisionAccess: CanonicalDivisionId[];
  defaultDivisionScope: DivisionAssignment;
  departmentScope: string[];
  specialistKnowledge: string[];
  responsibilities: string[];
  capabilities: string[];
  limitations: string[];
  kpiDefinitions: ExecutiveAgentKpiDefinition[];
  status: 'planning_ready_demo';
  executionEnabled: false;
  mode: 'DEMO_AI' | 'LIVE_AI';
  executionStatus: 'NOT_EXECUTED';
  approvalRequired: true;
  providerId: string;
}

export interface ExecutiveDependencyNote {
  fromAgentId: ExecutiveAgentId;
  targetDepartment: string;
  description: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
}

export interface ExecutiveRecommendationItem {
  id: string;
  title: string;
  divisionId: string;
  departmentKey: string;
  priority: string;
  rationale: string;
  executionStatus: 'NOT_EXECUTED';
}

export interface AgentConsultationResponse {
  requestId: string;
  agentId: ExecutiveAgentId;
  agentName: string;
  role: string;
  provider: string;
  mode: 'DEMO_AI' | 'LIVE_AI';
  model?: string;
  fallbackUsed?: boolean;
  disclaimer: string;
  organizationId: string;
  divisionScope: DivisionFilterScope;
  generatedAt: string;
  contextTimestamp: string;
  executiveSummary: string;
  findings: BrainFinding[];
  recommendations: ExecutiveRecommendationItem[];
  proposedStrategies: BrainStrategy[];
  proposedTasks: BrainProposedTask[];
  kpiInsights: ExecutiveAgentKpiInsight[];
  evidence: string[];
  assumptions: string[];
  risks: string[];
  dependencies: ExecutiveDependencyNote[];
  approvalRequired: true;
  executionEnabled?: false;
  executionStatus: 'NOT_EXECUTED';
  usage?: AIResponseUsageMeta;
}

export interface ConsolidatedBriefingResponse {
  requestId: string;
  provider: string;
  mode: 'DEMO_AI' | 'LIVE_AI';
  model?: string;
  fallbackUsed?: boolean;
  disclaimer: string;
  organizationId: string;
  divisionScope: DivisionFilterScope;
  generatedAt: string;
  participatingAgentIds: ExecutiveAgentId[];
  skippedAgentIds: { agentId: ExecutiveAgentId; reason: string }[];
  executiveSummary: string;
  crossDepartmentDependencies: ExecutiveDependencyNote[];
  agentReports: AgentConsultationResponse[];
  evidence: string[];
  assumptions: string[];
  risks: string[];
  approvalRequired: true;
  executionEnabled?: false;
  executionStatus: 'NOT_EXECUTED';
  usage?: AIResponseUsageMeta & { estimatedInputTokens?: number };
  briefingStatus?: 'COMPLETED' | 'PARTIALLY_COMPLETED' | 'RATE_LIMITED' | 'FAILED' | 'CANCELLED';
  partialResult?: boolean;
  failedAgentIds?: ExecutiveAgentId[];
  rateLimitedAgentIds?: ExecutiveAgentId[];
  cancelledAgentIds?: ExecutiveAgentId[];
  agentStatuses?: {
    agentId: ExecutiveAgentId;
    agentName: string;
    status: 'pending' | 'running' | 'completed' | 'rate_limited' | 'failed' | 'skipped' | 'cancelled';
    provider?: string;
    model?: string;
    latencyMs?: number;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    errorCategory?: string;
    errorMessage?: string;
    retryAfterMs?: number;
  }[];
  concurrencyUsed?: number;
  latencyMs?: number;
  tokenOptimization?: {
    sharedContextReused: boolean;
    baseContextReads: number;
    naiveContextReadsAvoided: number;
    estimatedTokensBeforeOptimization: number;
    estimatedTokensAfterOptimization: number;
    estimatedTokensSaved: number;
    truncatedAgentsCount: number;
  };
}

interface AgentListEnvelope {
  mode: 'DEMO_AI' | 'LIVE_AI';
  executionStatus: 'NOT_EXECUTED';
  approvalRequired: true;
  divisionScope: DivisionFilterScope;
  count: number;
  data: ExecutiveAgentDefinition[];
}

interface AgentSingleEnvelope {
  mode: 'DEMO_AI' | 'LIVE_AI';
  executionStatus: 'NOT_EXECUTED';
  approvalRequired: true;
  data: ExecutiveAgentDefinition;
}

function extractApiError(status: number, data: unknown, fallback: string): ApiClientError {
  const envelope = data as ApiErrorEnvelope | undefined;
  const message = envelope?.error?.message ?? envelope?.message ?? fallback;
  const code = envelope?.error?.code ?? 'api_error';
  const requestId = envelope?.error?.requestId;
  return new ApiClientError(message, status, code, requestId);
}

export async function fetchExecutiveAgents(
  divisionScope: DivisionFilterScope = 'all',
): Promise<ExecutiveAgentDefinition[]> {
  const query = divisionScope !== 'all' ? `?divisionScope=${encodeURIComponent(divisionScope)}` : '';
  const res = await apiRequest<AgentListEnvelope>(`/api/workforce/agents${query}`);
  if (!res.ok) {
    throw extractApiError(res.status, res.data, `Failed to load executive agents (HTTP ${res.status})`);
  }
  return res.data.data;
}

export async function fetchExecutiveAgentProfile(
  agentId: ExecutiveAgentId,
): Promise<ExecutiveAgentDefinition> {
  const res = await apiRequest<AgentSingleEnvelope>(
    `/api/workforce/agents/${encodeURIComponent(agentId)}`,
  );
  if (!res.ok) {
    throw extractApiError(res.status, res.data, `Failed to load agent profile (HTTP ${res.status})`);
  }
  return res.data.data;
}

export async function consultExecutiveAgent(params: {
  agentId: ExecutiveAgentId;
  prompt: string;
  divisionScope: DivisionFilterScope;
}): Promise<AgentConsultationResponse> {
  const res = await apiRequest<AgentConsultationResponse>('/api/workforce/consult', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw extractApiError(res.status, res.data, `Consultation failed (HTTP ${res.status})`);
  }
  return res.data;
}

export async function analyzeWithExecutiveAgent(params: {
  agentId: ExecutiveAgentId;
  divisionScope: DivisionFilterScope;
  prompt?: string;
}): Promise<AgentConsultationResponse> {
  const res = await apiRequest<AgentConsultationResponse>(
    `/api/workforce/agents/${encodeURIComponent(params.agentId)}/analyze`,
    {
      method: 'POST',
      body: JSON.stringify({
        divisionScope: params.divisionScope,
        ...(params.prompt ? { prompt: params.prompt } : {}),
      }),
    },
  );
  if (!res.ok) {
    throw extractApiError(res.status, res.data, `Agent analysis failed (HTTP ${res.status})`);
  }
  return res.data;
}

export async function requestConsolidatedBriefing(params: {
  divisionScope: DivisionFilterScope;
  prompt?: string;
  agentIds?: ExecutiveAgentId[];
}): Promise<ConsolidatedBriefingResponse> {
  const res = await apiRequest<ConsolidatedBriefingResponse>('/api/workforce/briefing', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw extractApiError(res.status, res.data, `Briefing request failed (HTTP ${res.status})`);
  }
  return res.data;
}
