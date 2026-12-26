import type { CanonicalDivisionId } from '../../../../../shared/domain/models';
import type { CompanyDataRepositories } from '../../../../../shared/repositories/contracts';
import { analyzeBusinessSituation } from '../analysis/BusinessAnalyzer';
import { buildCompanyContext } from '../context/CompanyContextBuilder';
import { planSuggestedGoals } from '../planning/GoalPlanner';
import { buildProposedStrategies } from '../planning/StrategyPlanner';
import { buildProposedTasks } from '../planning/TaskPlanner';
import type { AIProvider } from '../providers/AIProvider';
import { createAIProvider } from '../providers/AIProviderFactory';
import { synthesizeExecutiveDecision } from '../reasoning/DecisionEngine';
import { generateRecommendations } from '../reasoning/RecommendationEngine';
import {
  IntelligenceRequestType,
  type IntelligenceRequestInput,
  type IntelligenceResponsePayload,
} from '../types/intelligence';
import { validateIntelligenceResponse } from '../validation/AIResponseValidator';

export interface CEOBrainDependencies {
  readonly repositories: CompanyDataRepositories;
  readonly provider?: AIProvider;
}

export interface CEOBrainRunParams {
  readonly request: IntelligenceRequestInput;
  readonly organizationId: string;
  readonly authorizedDivisions: readonly CanonicalDivisionId[];
}

/**
 * Modular AI CEO Brain — Phase 4/7 Planning Engine.
 * Orchestrates context loading, business & revenue analysis, strategy/task
 * planning, replaceable provider generation (Mock or Groq), and strict schema validation.
 * Planning-only: never triggers external or consequential actions.
 */
export class CEOBrain {
  private readonly repositories: CompanyDataRepositories;
  private readonly provider: AIProvider;

  constructor(deps: CEOBrainDependencies) {
    this.repositories = deps.repositories;
    this.provider = deps.provider ?? createAIProvider();
  }

  async run(params: CEOBrainRunParams): Promise<IntelligenceResponsePayload> {
    const context = await buildCompanyContext({
      repositories: this.repositories,
      organizationId: params.organizationId,
      authorizedDivisions: params.authorizedDivisions,
      divisionScope: params.request.divisionScope,
    });

    const analysis = analyzeBusinessSituation(context);
    const recommendations = generateRecommendations(context, analysis.revenueGap);
    const allStrategies = buildProposedStrategies(context, analysis.revenueGap);
    const allTasks = buildProposedTasks(context, allStrategies);
    const suggestedGoals = planSuggestedGoals(context, analysis.revenueGap);

    const decision = synthesizeExecutiveDecision({
      requestType: params.request.requestType,
      prompt: params.request.prompt,
      context,
      analysis,
    });

    const includeStrategies =
      params.request.requestType === IntelligenceRequestType.GenerateStrategy ||
      params.request.requestType === IntelligenceRequestType.CompanyOverview ||
      params.request.requestType === IntelligenceRequestType.StrategicRecommendations ||
      params.request.requestType === IntelligenceRequestType.GenerateTaskPlan;

    const includeTasks =
      params.request.requestType === IntelligenceRequestType.GenerateTaskPlan ||
      params.request.requestType === IntelligenceRequestType.GenerateStrategy ||
      params.request.requestType === IntelligenceRequestType.StrategicRecommendations;

    const response = await this.provider.generateExecutiveResponse({
      request: params.request,
      context,
      analysisInput: {
        requestId: params.request.requestId,
        requestType: params.request.requestType,
        organizationId: context.organizationId,
        divisionScope: context.divisionScope,
        contextTimestamp: context.contextTimestamp,
        executiveSummary: decision.executiveSummary,
        revenueGap: analysis.revenueGap,
        findings: analysis.findings,
        recommendations,
        proposedStrategies: includeStrategies ? allStrategies : [],
        proposedTasks: includeTasks ? allTasks : [],
        suggestedGoals,
        evidence: decision.evidence,
        assumptions: decision.assumptions,
        risks: decision.risks,
      },
    });

    return validateIntelligenceResponse(response);
  }
}
