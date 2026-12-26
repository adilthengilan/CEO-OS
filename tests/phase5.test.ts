import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createInMemoryDemoRepositories } from '../shared/demo/inMemoryRepositories';
import { createDemoDatasetSnapshot } from '../shared/demo/seedDataset';
import { CANONICAL_ORGANIZATION_ID } from '../shared/domain/isolation';
import { createApiApp } from '../server/src/app';
import { createTestTokenVerifier, TEST_OWNER_HEADERS } from './testAuthHelper';
import { buildAgentContext } from '../server/src/core/workforce/context/AgentContextBuilder';
import { WorkforceOrchestrator } from '../server/src/core/workforce/orchestration/WorkforceOrchestrator';
import type { AgentProvider } from '../server/src/core/workforce/providers/AgentProvider';
import { EXECUTIVE_AGENT_DEFINITIONS } from '../server/src/core/workforce/registry/agentDefinitions';
import { AgentRegistry } from '../server/src/core/workforce/registry/AgentRegistry';
import type {
  AgentConsultationResponse,
  ConsolidatedBriefingResponse,
  ExecutiveAgentDefinition,
} from '../server/src/core/workforce/types/agent';
import {
  validateAgentResponse,
  validateConsolidatedBriefing,
} from '../server/src/core/workforce/validation/AgentResponseValidator';

const EXPECTED_IDS = [
  'ai-coo',
  'ai-cfo',
  'ai-cro',
  'ai-cmo',
  'ai-cto',
  'ai-chro',
  'ai-customer-success',
  'ai-business-setup',
];

describe('Phase 5 Executive Agent Definitions & Registry', () => {
  it('defines all 8 specialist agents with strict planning-only invariants', () => {
    const registry = new AgentRegistry();
    const agents = registry.list();
    assert.equal(agents.length, 8);
    assert.deepEqual(
      agents.map((a) => a.id),
      EXPECTED_IDS,
    );

    const uniqueIds = new Set(agents.map((a) => a.id));
    assert.equal(uniqueIds.size, 8);

    for (const agent of agents) {
      assert.equal(agent.reportingLine, 'CEO');
      assert.equal(agent.executionEnabled, false);
      assert.equal(agent.mode, 'DEMO_AI');
      assert.equal(agent.executionStatus, 'NOT_EXECUTED');
      assert.equal(agent.approvalRequired, true);
      assert.equal(agent.providerId, 'mock-agent-provider-v1');
      assert.ok(agent.kpiDefinitions.length >= 2);
      assert.ok(agent.limitations.length >= 4);
      assert.ok(agent.specialistKnowledge.length >= 3);
    }
  });

  it('rejects duplicate IDs and unsafe executionEnabled invariant overrides', () => {
    const first = EXECUTIVE_AGENT_DEFINITIONS[0];
    assert.throws(() => new AgentRegistry([first, first]), /Duplicate executive agent ID/);

    const unsafe = {
      ...first,
      executionEnabled: true,
    } as unknown as ExecutiveAgentDefinition;
    assert.throws(() => new AgentRegistry([unsafe]), /Safety invariant violated/);
  });
});

describe('Phase 5 Isolation, Department Scope & PII Minimization', () => {
  it('enforces division access restrictions for specialist advisors', async () => {
    const repos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const orchestrator = new WorkforceOrchestrator({ repositories: repos });

    // ai-business-setup is Tamkin Express only
    await assert.rejects(
      () =>
        orchestrator.consultAgent({
          requestId: 'req_block_setup_adziink',
          agentId: 'ai-business-setup',
          prompt: 'Check Adziink deals',
          organizationId: CANONICAL_ORGANIZATION_ID,
          callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
          divisionScope: 'adziink',
        }),
      /not authorized to access division "adziink"/,
    );

    // ai-cmo and ai-cto are Adziink only
    for (const adziinkAgent of ['ai-cmo', 'ai-cto'] as const) {
      await assert.rejects(
        () =>
          orchestrator.consultAgent({
            requestId: `req_block_${adziinkAgent}_tamkin`,
            agentId: adziinkAgent,
            prompt: 'Check Tamkin Express records',
            organizationId: CANONICAL_ORGANIZATION_ID,
            callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
            divisionScope: 'tamkin_express',
          }),
        /not authorized to access division "tamkin_express"/,
      );
    }
  });

  it('isolates foreign organizations and minimizes PII and department scope', async () => {
    const repos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const registry = new AgentRegistry();
    const cto = registry.requireById('ai-cto');

    const ctx = await buildAgentContext({
      agent: cto,
      repositories: repos,
      organizationId: CANONICAL_ORGANIZATION_ID,
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      requestedDivisionScope: 'adziink',
    });

    assert.equal(ctx.effectiveDivisionScope, 'adziink');
    assert.ok(ctx.snapshot.departments.every((d) => d.key === 'technology'));
    assert.ok(ctx.snapshot.taskSummaries.every((t) => t.departmentKey === 'technology'));

    const serialized = JSON.stringify(ctx);
    assert.ok(!serialized.includes('@'), 'Agent context must not expose email addresses');
    assert.ok(!serialized.includes('Faisal Al-Nuaimi'), 'Agent context must not expose lead PII');

    // Foreign organization sees zero seed data (and ai-cto receives zero financial fields)
    const foreignCtx = await buildAgentContext({
      agent: cto,
      repositories: repos,
      organizationId: 'org-unrelated-tenant',
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      requestedDivisionScope: 'adziink',
    });
    assert.equal(foreignCtx.snapshot.departments.length, 0);
    assert.equal(foreignCtx.snapshot.taskSummaries.length, 0);
    assert.equal(foreignCtx.snapshot.revenue, undefined);

    const cfo = registry.requireById('ai-cfo');
    const foreignCfoCtx = await buildAgentContext({
      agent: cfo,
      repositories: repos,
      organizationId: 'org-unrelated-tenant',
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      requestedDivisionScope: 'all',
    });
    assert.equal(foreignCfoCtx.snapshot.revenue?.bookedFils, 0);
  });
});

describe('Phase 5 Orchestration, Briefing, Validator & Zero Side Effects', () => {
  it('consults an executive advisor and generates consolidated briefings without mutating tasks', async () => {
    const repos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const orchestrator = new WorkforceOrchestrator({ repositories: repos });
    const ctx = {
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'] as const,
    };

    const beforeTasks = await repos.tasks.list(ctx);

    const consult = await orchestrator.consultAgent({
      requestId: 'req_cfo_consult',
      agentId: 'ai-cfo',
      prompt: 'Analyze annual revenue gap and receivables.',
      organizationId: CANONICAL_ORGANIZATION_ID,
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'all',
    });

    assert.equal(consult.agentId, 'ai-cfo');
    assert.equal(consult.provider, 'mock-agent-provider-v1');
    assert.equal(consult.mode, 'DEMO_AI');
    assert.equal(consult.executionStatus, 'NOT_EXECUTED');
    assert.equal(consult.approvalRequired, true);
    assert.ok(consult.executiveSummary.includes('DEMO AI OUTPUT'));
    assert.ok(consult.kpiInsights.length > 0);
    assert.ok(consult.recommendations.length > 0);
    assert.ok(consult.evidence.length > 0);
    assert.ok(consult.assumptions.length > 0);
    assert.ok(consult.risks.length > 0);
    assert.ok(consult.dependencies.length > 0);
    assert.ok(consult.proposedTasks.every((t) => t.executionStatus === 'NOT_EXECUTED'));

    // Single-division briefing skips incompatible agents honestly
    const tamkinBriefing = await orchestrator.generateConsolidatedBriefing({
      requestId: 'req_tamkin_briefing',
      organizationId: CANONICAL_ORGANIZATION_ID,
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'tamkin_express',
    });

    assert.equal(tamkinBriefing.mode, 'DEMO_AI');
    assert.equal(tamkinBriefing.executionStatus, 'NOT_EXECUTED');
    assert.equal(tamkinBriefing.approvalRequired, true);
    assert.equal(tamkinBriefing.participatingAgentIds.length, 6);
    assert.equal(tamkinBriefing.skippedAgentIds.length, 2);
    assert.deepEqual(
      tamkinBriefing.skippedAgentIds.map((s) => s.agentId).sort(),
      ['ai-cmo', 'ai-cto'],
    );

    const adziinkBriefing = await orchestrator.generateConsolidatedBriefing({
      requestId: 'req_adziink_briefing',
      organizationId: CANONICAL_ORGANIZATION_ID,
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'adziink',
    });
    assert.equal(adziinkBriefing.participatingAgentIds.length, 7);
    assert.equal(adziinkBriefing.skippedAgentIds.length, 1);
    assert.equal(adziinkBriefing.skippedAgentIds[0].agentId, 'ai-business-setup');

    const afterTasks = await repos.tasks.list(ctx);
    assert.equal(afterTasks.length, beforeTasks.length);
  });

  it('rejects invalid provider outputs missing DEMO AI OUTPUT or claiming EXECUTED', async () => {
    const unsafeProvider: AgentProvider = {
      providerId: 'unsafe-agent-provider',
      isMock: true,
      async generateConsultation(params): Promise<AgentConsultationResponse> {
        return {
          ...params.analysisPayload,
          provider: 'unsafe-agent-provider',
          mode: 'DEMO_AI',
          disclaimer: 'unsafe',
          generatedAt: new Date().toISOString(),
          approvalRequired: true,
          executionStatus: 'EXECUTED' as unknown as 'NOT_EXECUTED',
        };
      },
    };

    const repos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const orchestrator = new WorkforceOrchestrator({ repositories: repos, provider: unsafeProvider });

    await assert.rejects(
      () =>
        orchestrator.consultAgent({
          requestId: 'req_unsafe_agent',
          agentId: 'ai-coo',
          prompt: 'Trigger unsafe status',
          organizationId: CANONICAL_ORGANIZATION_ID,
          callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
          divisionScope: 'all',
        }),
      /Safety policy violation/,
    );

    assert.throws(() =>
      validateAgentResponse({
        requestId: 'r',
        agentId: 'ai-coo',
        agentName: 'AI COO',
        role: 'Ops',
        provider: 'mock',
        mode: 'DEMO_AI',
        disclaimer: 'd',
        organizationId: CANONICAL_ORGANIZATION_ID,
        divisionScope: 'all',
        generatedAt: '',
        contextTimestamp: '',
        executiveSummary: 'Missing required demo label',
        findings: [],
        recommendations: [],
        proposedStrategies: [],
        proposedTasks: [],
        kpiInsights: [],
        evidence: [],
        assumptions: [],
        risks: [],
        dependencies: [],
        approvalRequired: true,
        executionStatus: 'NOT_EXECUTED',
      }),
    );

    assert.throws(() =>
      validateConsolidatedBriefing({
        mode: 'DEMO_AI',
        executionStatus: 'EXECUTED',
        approvalRequired: true,
        agentReports: [],
      } as unknown as ConsolidatedBriefingResponse),
    );
  });
});

describe('Phase 5 Workforce API HTTP Integration', () => {
  it('serves all 5 endpoints with validation, 404 unknown agent, and 403 isolation errors', async () => {
    const app = createApiApp({ tokenVerifier: createTestTokenVerifier() });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. GET /api/workforce/agents
      const listRes = await fetch(`${baseUrl}/api/workforce/agents`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(listRes.status, 200);
      const listJson = (await listRes.json()) as {
        mode: string;
        executionStatus: string;
        approvalRequired: boolean;
        count: number;
        data: ExecutiveAgentDefinition[];
      };
      assert.equal(listJson.mode, 'DEMO_AI');
      assert.equal(listJson.executionStatus, 'NOT_EXECUTED');
      assert.equal(listJson.approvalRequired, true);
      assert.equal(listJson.count, 8);

      // 2. GET /api/workforce/agents/:agentId
      const singleRes = await fetch(`${baseUrl}/api/workforce/agents/ai-cfo`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(singleRes.status, 200);
      const singleJson = (await singleRes.json()) as { data: ExecutiveAgentDefinition };
      assert.equal(singleJson.data.id, 'ai-cfo');

      // 404 unknown agent
      const missingRes = await fetch(`${baseUrl}/api/workforce/agents/ai-unknown`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(missingRes.status, 404);

      // 3. POST /api/workforce/consult
      const consultRes = await fetch(`${baseUrl}/api/workforce/consult`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          agentId: 'ai-cro',
          prompt: 'How should we strengthen cross-division referrals?',
          divisionScope: 'all',
        }),
      });
      assert.equal(consultRes.status, 200);
      const consultJson = (await consultRes.json()) as AgentConsultationResponse;
      assert.equal(consultJson.agentId, 'ai-cro');
      assert.equal(consultJson.mode, 'DEMO_AI');
      assert.equal(consultJson.executionStatus, 'NOT_EXECUTED');
      assert.equal(consultJson.approvalRequired, true);

      // 403 unauthorized division
      const forbiddenRes = await fetch(`${baseUrl}/api/workforce/consult`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          agentId: 'ai-business-setup',
          prompt: 'Read Adziink pipeline',
          divisionScope: 'adziink',
        }),
      });
      assert.equal(forbiddenRes.status, 403);

      // 403 cross-org rejection
      const crossOrgRes = await fetch(`${baseUrl}/api/workforce/consult`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          agentId: 'ai-cfo',
          prompt: 'Read foreign org revenue',
          organizationId: 'org-evil-tenant',
        }),
      });
      assert.equal(crossOrgRes.status, 403);

      // 400 empty prompt
      const badPromptRes = await fetch(`${baseUrl}/api/workforce/consult`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          agentId: 'ai-cfo',
          prompt: '   ',
        }),
      });
      assert.equal(badPromptRes.status, 400);

      // 4. POST /api/workforce/briefing
      const briefingRes = await fetch(`${baseUrl}/api/workforce/briefing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({ divisionScope: 'all' }),
      });
      assert.equal(briefingRes.status, 200);
      const briefingJson = (await briefingRes.json()) as ConsolidatedBriefingResponse;
      assert.equal(briefingJson.participatingAgentIds.length, 8);
      assert.equal(briefingJson.executionStatus, 'NOT_EXECUTED');

      // 5. POST /api/workforce/agents/:agentId/analyze
      const analyzeRes = await fetch(`${baseUrl}/api/workforce/agents/ai-business-setup/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({ divisionScope: 'tamkin_express' }),
      });
      assert.equal(analyzeRes.status, 200);
      const analyzeJson = (await analyzeRes.json()) as AgentConsultationResponse;
      assert.equal(analyzeJson.agentId, 'ai-business-setup');
      assert.equal(analyzeJson.divisionScope, 'tamkin_express');
      assert.equal(analyzeJson.executionStatus, 'NOT_EXECUTED');
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});
