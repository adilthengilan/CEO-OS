import type { DivisionFilterScope } from '../../../shared/domain/models';
import { apiRequest } from './client';

export type IntelligenceRequestType =
  | 'company_overview'
  | 'revenue_analysis'
  | 'division_analysis'
  | 'strategic_recommendations'
  | 'generate_strategy'
  | 'generate_task_plan'
  | 'business_question';

export interface BrainFinding {
  id: string;
  category: string;
  severity: 'critical' | 'warning' | 'info' | 'positive';
  divisionId: string;
  title: string;
  detail: string;
  basis: 'measured_demo_record' | 'planning_assumption';
}

export interface BrainStrategy {
  id: string;
  title: string;
  businessProblem: string;
  strategicObjective: string;
  divisionId: string;
  departmentKey: string;
  expectedBusinessImpact: string;
  priority: string;
  supportingEvidence: string[];
  assumptions: string[];
  risks: string[];
  suggestedKpis: string[];
  successCriteria: string[];
  proposedMilestones: { milestone: string; targetWindow: string }[];
  estimatedTimeline: string;
  executionStatus: 'NOT_EXECUTED';
}

export interface BrainProposedTask {
  id: string;
  title: string;
  description: string;
  divisionId: string;
  departmentKey: string;
  suggestedRole: string;
  priority: string;
  estimatedEffort: string;
  dueDateSuggestion: string;
  dependencies: string[];
  expectedOutcome: string;
  successCriteria: string;
  executionStatus: 'NOT_EXECUTED';
}

export interface BrainRevenueGap {
  scope: DivisionFilterScope;
  annualTargetFils: number;
  monthlyTargetFils: number;
  currentBookedFils: number;
  currentInvoicedFils: number;
  currentCollectedFils: number;
  currentRecognizedFils: number;
  remainingAnnualTargetFils: number;
  monthlyTargetGapFils: number;
  requiredMonthlyRunRateFils: number;
}

export interface AIResponseUsageMeta {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  latencyMs?: number;
}

export interface BrainResponse {
  requestId: string;
  requestType: IntelligenceRequestType;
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
  revenueGap: BrainRevenueGap;
  findings: BrainFinding[];
  recommendations: {
    id: string;
    title: string;
    divisionId: string;
    departmentKey: string;
    priority: string;
    rationale: string;
    executionStatus: 'NOT_EXECUTED';
  }[];
  proposedStrategies: BrainStrategy[];
  proposedTasks: BrainProposedTask[];
  evidence: string[];
  assumptions: string[];
  risks: string[];
  approvalRequired: true;
  executionEnabled?: false;
  executionStatus: 'NOT_EXECUTED';
  usage?: AIResponseUsageMeta;
}

export async function submitIntelligenceRequest(params: {
  prompt: string;
  requestType?: IntelligenceRequestType;
  divisionScope?: DivisionFilterScope;
}): Promise<BrainResponse> {
  const res = await apiRequest<BrainResponse>('/api/intelligence/request', {
    method: 'POST',
    body: JSON.stringify({
      prompt: params.prompt,
      requestType: params.requestType ?? 'business_question',
      divisionScope: params.divisionScope ?? 'all',
    }),
  });
  if (!res.ok) {
    const errBody = res.data as { error?: { message?: string }; message?: string } | undefined;
    const msg = errBody?.error?.message ?? errBody?.message ?? `Intelligence request failed (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return res.data;
}
