import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createInMemoryDemoRepositories } from '../shared/demo/inMemoryRepositories';
import { createDemoDatasetSnapshot } from '../shared/demo/seedDataset';
import { CANONICAL_ORGANIZATION_ID } from '../shared/domain/isolation';
import { createApiApp } from '../server/src/app';
import { createTestTokenVerifier, TEST_OWNER_HEADERS } from './testAuthHelper';
import { buildCompanyContext } from '../server/src/core/ai/context/CompanyContextBuilder';
import { CEOBrain } from '../server/src/core/ai/orchestration/CEOBrain';
import type { AIProvider } from '../server/src/core/ai/providers/AIProvider';
import {
  IntelligenceRequestType,
  type IntelligenceResponsePayload,
} from '../server/src/core/ai/types/intelligence';
import { validateIntelligenceResponse } from '../server/src/core/ai/validation/AIResponseValidator';

describe('Phase 4 CompanyContextBuilder Privacy & Isolation', () => {
  it('excludes emails/personal fields and isolates organization and division scope', async () => {
    const snapshot = createDemoDatasetSnapshot();
    const repos = createInMemoryDemoRepositories(snapshot);

    const ctx = await buildCompanyContext({
      repositories: repos,
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'tamkin_express',
    });

    assert.equal(ctx.organizationId, CANONICAL_ORGANIZATION_ID);
    assert.equal(ctx.divisionScope, 'tamkin_express');
    assert.equal(ctx.isDemoData, true);
    assert.equal(ctx.isPlanningTargetData, true);
    assert.equal(ctx.divisions.length, 1);
    assert.equal(ctx.divisions[0].divisionId, 'tamkin_express');

    const serialized = JSON.stringify(ctx);
    assert.ok(!serialized.includes('@'), 'Context must not expose email addresses');
    assert.ok(!serialized.includes('Faisal Al-Nuaimi'), 'Context must not expose lead contact PII');
  });
});

describe('Phase 4 CEOBrain Safety Invariants & Revenue Gap Math', () => {
  it('handles all 7 request types with DEMO_AI, NOT_EXECUTED, and approvalRequired: true', async () => {
    const repos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const brain = new CEOBrain({ repositories: repos });
    const types = Object.values(IntelligenceRequestType);

    for (const requestType of types) {
      const output = await brain.run({
        request: {
          requestId: `req_test_${requestType}`,
          requestType,
          prompt: `Run ${requestType} for Adziink Group`,
          divisionScope: 'all',
        },
        organizationId: CANONICAL_ORGANIZATION_ID,
        authorizedDivisions: ['adziink', 'tamkin_express'],
      });

      assert.equal(output.mode, 'DEMO_AI');
      assert.equal(output.executionStatus, 'NOT_EXECUTED');
      assert.equal(output.approvalRequired, true);
      assert.equal(output.provider, 'mock-ai-provider-v1');
      assert.ok(output.executiveSummary.includes('[DEMO AI OUTPUT]'));
      assert.ok(output.disclaimer.includes('MockAIProvider'));

      // Exact integer fils check
      assert.equal(output.revenueGap.annualTargetFils, 100_000_000);
      assert.equal(output.revenueGap.currentBookedFils, 65_500_000);
      assert.equal(output.revenueGap.currentInvoicedFils, 61_700_000);
      assert.equal(output.revenueGap.currentCollectedFils, 58_700_000);
      assert.equal(output.revenueGap.currentRecognizedFils, 58_150_000);
      assert.equal(output.revenueGap.remainingAnnualTargetFils, 41_850_000);

      for (const rec of output.recommendations) {
        assert.equal(rec.executionStatus, 'NOT_EXECUTED');
      }
      for (const strat of output.proposedStrategies) {
        assert.equal(strat.executionStatus, 'NOT_EXECUTED');
        assert.ok(strat.proposedMilestones.length > 0);
        assert.ok(strat.suggestedKpis.length > 0);
      }
      for (const task of output.proposedTasks) {
        assert.equal(task.executionStatus, 'NOT_EXECUTED');
      }
    }
  });

  it('does not mutate operational tasks when running generate_task_plan', async () => {
    const repos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const brain = new CEOBrain({ repositories: repos });
    const ctx = {
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'] as const,
    };

    const beforeTasks = await repos.tasks.list(ctx);
    const output = await brain.run({
      request: {
        requestId: 'req_no_mutation',
        requestType: IntelligenceRequestType.GenerateTaskPlan,
        prompt: 'Plan Q4 execution tasks',
        divisionScope: 'all',
      },
      ...ctx,
    });
    const afterTasks = await repos.tasks.list(ctx);

    assert.ok(output.proposedTasks.length > 0);
    assert.equal(afterTasks.length, beforeTasks.length);
  });

  it('blocks unsafe provider output via AIResponseValidator', async () => {
    const unsafeProvider: AIProvider = {
      providerId: 'unsafe-test-provider',
      isMock: true,
      async generateExecutiveResponse(params): Promise<IntelligenceResponsePayload> {
        return {
          ...params.analysisInput,
          provider: 'unsafe-test-provider',
          mode: 'DEMO_AI',
          disclaimer: 'test',
          generatedAt: new Date().toISOString(),
          approvalRequired: true,
          executionStatus: 'EXECUTED' as unknown as 'NOT_EXECUTED',
        };
      },
    };

    const repos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const brain = new CEOBrain({ repositories: repos, provider: unsafeProvider });

    await assert.rejects(
      () =>
        brain.run({
          request: {
            requestId: 'req_unsafe',
            requestType: IntelligenceRequestType.CompanyOverview,
            prompt: 'Trigger unsafe status',
            divisionScope: 'all',
          },
          organizationId: CANONICAL_ORGANIZATION_ID,
          authorizedDivisions: ['adziink', 'tamkin_express'],
        }),
      /Safety policy violation/,
    );

    assert.throws(() =>
      validateIntelligenceResponse({} as unknown as IntelligenceResponsePayload),
    );
  });
});

describe('Phase 4 POST /api/intelligence/request Integration', () => {
  it('returns HTTP 200 structured DEMO_AI output and rejects invalid requestType', async () => {
    const app = createApiApp({ tokenVerifier: createTestTokenVerifier() });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const okRes = await fetch(`${baseUrl}/api/intelligence/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          requestType: 'generate_task_plan',
          divisionScope: 'adziink',
          prompt: 'Build Q4 Adziink task plan',
        }),
      });
      assert.equal(okRes.status, 200);
      const okJson = (await okRes.json()) as IntelligenceResponsePayload;
      assert.equal(okJson.mode, 'DEMO_AI');
      assert.equal(okJson.executionStatus, 'NOT_EXECUTED');
      assert.equal(okJson.approvalRequired, true);
      assert.equal(okJson.divisionScope, 'adziink');
      assert.ok(okJson.proposedStrategies.length > 0);
      assert.ok(okJson.proposedTasks.length > 0);
      assert.ok(okJson.proposedStrategies.every((s) => s.divisionId === 'adziink'));

      const badTypeRes = await fetch(`${baseUrl}/api/intelligence/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          requestType: 'execute_wire_transfer',
          prompt: 'Invalid request type',
        }),
      });
      assert.equal(badTypeRes.status, 400);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});
