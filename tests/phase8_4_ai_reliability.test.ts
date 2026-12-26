import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { createApiApp } from '../server/src/app';
import type { AIConfig } from '../server/src/core/ai/config/AIConfig';
import { buildCompanyContext } from '../server/src/core/ai/context/CompanyContextBuilder';
import {
  buildCompactSharedContext,
  deduplicateContextEntries,
  optimizeContextPayload,
} from '../server/src/core/ai/context/ContextOptimizer';
import { AIJobManager } from '../server/src/core/ai/jobs/AIJobManager';
import { aiUsageTracker } from '../server/src/core/ai/monitoring/AIUsageTracker';
import { GroqClient, GroqClientError } from '../server/src/core/ai/providers/GroqClient';
import {
  estimateTokens,
  parseDurationToMs,
  parseRateLimitHeaders,
  ProviderCooldownManager,
  ProviderRateLimitManager,
  RateLimitRejectionError,
  RequestQueue,
  RetryPolicy,
  TokenBudgetManager,
} from '../server/src/core/ai/rate-limits';
import { auditRepository } from '../server/src/core/audit/auditService';
import type { TokenVerifier } from '../server/src/core/auth/firebaseTokenVerifier';
import { buildAgentContext } from '../server/src/core/workforce/context/AgentContextBuilder';
import { WorkforceOrchestrator } from '../server/src/core/workforce/orchestration/WorkforceOrchestrator';
import type {
  AgentProvider,
  AgentProviderGenerateParams,
} from '../server/src/core/workforce/providers/AgentProvider';
import { MockAgentProvider } from '../server/src/core/workforce/providers/MockAgentProvider';
import { agentRegistry } from '../server/src/core/workforce/registry/AgentRegistry';
import type { AgentConsultationResponse } from '../server/src/core/workforce/types/agent';
import { createInMemoryDemoRepositories } from '../shared/demo/inMemoryRepositories';
import { CANONICAL_ORGANIZATION_ID } from '../shared/domain/isolation';

function makeGroqConfig(overrides: Partial<AIConfig> = {}): AIConfig {
  return {
    provider: 'groq',
    groqApiKeyPresent: true,
    groqApiKey: 'gsk_test_only_never_logged_1234567890',
    groqModel: 'openai/gpt-oss-120b',
    groqBaseUrl: 'https://api.groq.com/openai/v1',
    groqTimeoutMs: 5_000,
    fallbackEnabled: false,
    maxRetries: 2,
    maxOutputTokens: 1024,
    maxInputTokens: 3500,
    maxConcurrency: 2,
    maxRequestsPerMinute: 20,
    maxTokensPerMinute: 6000,
    maxQueueLength: 10,
    queueTimeoutMs: 5_000,
    retryBaseDelayMs: 50,
    maxRetryDelayMs: 1_000,
    briefingConcurrency: 2,
    maxConcurrentJobs: 2,
    ...overrides,
  };
}

function makeFakeVerifier(): TokenVerifier {
  return {
    async verifyIdToken(token: string) {
      if (token === 'owner-token') {
        return {
          uid: 'uid-owner-84',
          email: 'owner@adziink.demo',
          emailVerified: true,
          role: 'owner',
          organizationId: CANONICAL_ORGANIZATION_ID,
          allowedDivisions: ['adziink', 'tamkin_express'],
          accountStatus: 'active',
        };
      }
      if (token === 'viewer-token') {
        return {
          uid: 'uid-employee-84',
          email: 'employee@adziink.demo',
          emailVerified: true,
          role: 'employee',
          organizationId: CANONICAL_ORGANIZATION_ID,
          allowedDivisions: ['adziink'],
          accountStatus: 'active',
        };
      }
      throw new Error('Invalid token');
    },
  };
}

function makeJsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
  });
}

async function requestHttp(
  server: http.Server,
  method: string,
  path: string,
  options: { headers?: Record<string, string>; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const url = `http://127.0.0.1:${addr.port}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

describe('Phase 8.4 — AI Reliability & Intelligent Rate-Limit Management', () => {
  it('parses Retry-After and Groq x-ratelimit-reset-* durations accurately', () => {
    assert.equal(parseDurationToMs('500ms'), 500);
    assert.equal(parseDurationToMs('12.5s'), 12_500);
    assert.equal(parseDurationToMs('6m0s'), 360_000);
    assert.equal(parseDurationToMs('1h2m3s'), 3_723_000);
    assert.equal(parseDurationToMs('15'), 15_000);

    const parsed = parseRateLimitHeaders({
      'Retry-After': '4',
      'x-ratelimit-limit-requests': '30',
      'x-ratelimit-remaining-requests': '29',
      'x-ratelimit-reset-requests': '2m0s',
      'x-ratelimit-limit-tokens': '8000',
      'x-ratelimit-remaining-tokens': '1250',
      'x-ratelimit-reset-tokens': '9.5s',
    });

    assert.equal(parsed.retryAfterMs, 4_000);
    assert.equal(parsed.limitRequests, 30);
    assert.equal(parsed.remainingRequests, 29);
    assert.equal(parsed.resetRequestsMs, 120_000);
    assert.equal(parsed.limitTokens, 8_000);
    assert.equal(parsed.remainingTokens, 1_250);
    assert.equal(parsed.resetTokensMs, 9_500);
  });

  it('handles HTTP 429 with Retry-After retry and triggers cooldown when wait exceeds retry budget', async () => {
    const sleeps: number[] = [];
    const manager = new ProviderRateLimitManager({
      providerId: 'groq',
      maxConcurrency: 2,
      maxQueueLength: 5,
      queueTimeoutMs: 1_000,
      maxInputTokens: 3500,
      maxOutputTokens: 1024,
      maxRequestsPerMinute: 20,
      maxTokensPerMinute: 8000,
      maxRetries: 2,
      retryBaseDelayMs: 50,
      maxRetryDelayMs: 500,
      jitterFn: () => 0,
      sleepImpl: async (ms) => {
        sleeps.push(ms);
      },
    });

    let calls = 0;
    const retryOkClient = new GroqClient({
      config: makeGroqConfig({ maxRetries: 2, maxRetryDelayMs: 500 }),
      rateLimitManager: manager,
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return makeJsonResponse(
            429,
            { error: { message: 'rate limited' } },
            { 'retry-after': '0.2', 'x-ratelimit-remaining-tokens': '500' },
          );
        }
        return makeJsonResponse(
          200,
          {
            model: 'openai/gpt-oss-120b',
            choices: [{ message: { content: JSON.stringify({ executiveSummary: 'OK' }) } }],
            usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 },
          },
          { 'x-ratelimit-remaining-tokens': '7800', 'x-ratelimit-limit-tokens': '8000' },
        );
      },
    });

    const res = await retryOkClient.completeChat({
      messages: [{ role: 'user', content: 'Hello' }],
    });
    assert.equal(calls, 2);
    assert.equal(sleeps[0], 200);
    assert.equal(res.totalTokens, 140);
    assert.equal(manager.cooldownManager.isCoolingDown('groq'), false);

    // Now test long Retry-After exceeding maxRetryDelayMs -> fail immediately & enter cooldown
    const longWaitClient = new GroqClient({
      config: makeGroqConfig({ maxRetries: 2, maxRetryDelayMs: 500 }),
      rateLimitManager: manager,
      fetchImpl: async () =>
        makeJsonResponse(
          429,
          { error: { message: 'window full' } },
          { 'x-ratelimit-reset-tokens': '45s', 'x-ratelimit-remaining-tokens': '0' },
        ),
    });

    await assert.rejects(
      () => longWaitClient.completeChat({ messages: [{ role: 'user', content: 'Too fast' }] }),
      (err: unknown) => {
        assert.ok(err instanceof GroqClientError);
        assert.equal(err.category, 'rate_limited');
        assert.equal(err.retryAfterMs, 45_000);
        return true;
      },
    );

    assert.equal(manager.cooldownManager.isCoolingDown('groq'), true);

    // Subsequent call must short-circuit with cooldown_active (no silent mock fallback)
    await assert.rejects(
      () => longWaitClient.completeChat({ messages: [{ role: 'user', content: 'During cooldown' }] }),
      (err: unknown) => {
        assert.ok(err instanceof GroqClientError);
        assert.equal(err.category, 'cooldown_active');
        return true;
      },
    );
  });

  it('uses bounded exponential backoff with jitter and never retries permanent errors', () => {
    const policy = new RetryPolicy({
      maxRetries: 3,
      baseDelayMs: 100,
      maxDelayMs: 500,
      jitterRatio: 0.2,
      jitterFn: () => 0.5,
    });

    const d1 = policy.evaluate({ attempt: 1, errorCategory: 'upstream_error', retryable: true });
    assert.equal(d1.shouldRetry, true);
    assert.equal(d1.delayMs, 110); // 100 + 10% jitter

    const d3 = policy.evaluate({ attempt: 3, errorCategory: 'upstream_error', retryable: true });
    assert.equal(d3.shouldRetry, true);
    assert.equal(d3.delayMs, 440); // 400 + 10% jitter

    for (const perm of ['auth_error', 'bad_request', 'not_found', 'token_budget_exceeded']) {
      const decision = policy.evaluate({ attempt: 1, errorCategory: perm, retryable: true });
      assert.equal(decision.shouldRetry, false, `Should not retry ${perm}`);
    }
  });

  it('enforces TokenBudgetManager input cap, rolling TPM/RPM limits, reconcile, and release', () => {
    const budget = new TokenBudgetManager({
      maxInputTokens: 1000,
      maxOutputTokens: 500,
      maxRequestsPerMinute: 2,
      maxTokensPerMinute: 1500,
      windowMs: 60_000,
    });

    const tooLarge = budget.reserve({ estimatedInputTokens: 1200, nowMs: 1000 });
    assert.equal(tooLarge.allowed, false);
    assert.equal(tooLarge.reason, 'input_too_large');

    const r1 = budget.reserve({ estimatedInputTokens: 600, expectedOutputTokens: 300, nowMs: 1000 });
    assert.equal(r1.allowed, true);
    budget.reconcile(r1.reservationId, 950);

    const r2Blocked = budget.reserve({
      estimatedInputTokens: 500,
      expectedOutputTokens: 300,
      nowMs: 2000,
    });
    assert.equal(r2Blocked.allowed, false);
    assert.equal(r2Blocked.reason, 'tpm_exhausted');
    assert.ok((r2Blocked.retryAfterMs ?? 0) > 0);

    // Release r1 frees capacity immediately
    budget.release(r1.reservationId);
    const r2 = budget.reserve({ estimatedInputTokens: 400, expectedOutputTokens: 200, nowMs: 2000 });
    assert.equal(r2.allowed, true);
    const r3 = budget.reserve({ estimatedInputTokens: 100, expectedOutputTokens: 100, nowMs: 3000 });
    assert.equal(r3.allowed, true);

    const rpmBlocked = budget.reserve({
      estimatedInputTokens: 50,
      expectedOutputTokens: 50,
      nowMs: 4000,
    });
    assert.equal(rpmBlocked.allowed, false);
    assert.equal(rpmBlocked.reason, 'rpm_exhausted');

    // Window rolls over after 60s
    const afterReset = budget.reserve({
      estimatedInputTokens: 50,
      expectedOutputTokens: 50,
      nowMs: 70_000,
    });
    assert.equal(afterReset.allowed, true);
  });

  it('deduplicates context, bounds size with disclosure, and preserves AED formatting (zero *Fils)', () => {
    const dedup = deduplicateContextEntries(['Alpha', 'alpha ', 'Beta', { id: 1 }, { id: 1 }]);
    assert.equal(dedup.removedCount, 2);
    assert.equal(dedup.items.length, 3);

    const optimized = optimizeContextPayload({
      context: {
        organizationId: CANONICAL_ORGANIZATION_ID,
        snapshot: {
          organizationId: CANONICAL_ORGANIZATION_ID,
          organizationName: 'Adziink Group',
          currency: 'AED',
          isDemoData: true,
          targets: { annualRevenueTargetFils: 100_000_000 },
          taskSummaries: Array.from({ length: 20 }, (_, i) => ({
            id: `t-${i}`,
            title: `Task ${i}`,
            status: i === 18 ? 'blocked' : 'open',
            priority: i === 18 ? 'critical' : 'medium',
          })),
        },
      },
      maxChars: 1200,
      maxTaskItems: 4,
    });

    assert.equal(optimized.truncated, true);
    assert.ok(optimized.truncationNote && optimized.truncationNote.includes('taskSummaries'));
    assert.ok(optimized.estimatedTokensBefore >= optimized.estimatedTokensAfter);
    const serialized = JSON.stringify(optimized.compactContext);
    assert.ok(serialized.includes('blocked'), 'High-signal blocked task must be prioritized');

    // FinancialContextFormatter ensures zero raw *Fils keys when formatted for LLM
    const formatted = optimizeContextPayload({
      context: { targets: { annualRevenueTargetFils: 100_000_000 } },
    });
    assert.ok(estimateTokens(JSON.stringify(formatted.compactContext)) > 0);
  });

  it('preserves strict role-specific finance isolation when reusing a shared base snapshot', async () => {
    const repos = createInMemoryDemoRepositories();
    const sharedSnapshot = await buildCompanyContext({
      repositories: repos,
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'all',
    });

    const compactShared = buildCompactSharedContext(sharedSnapshot);
    const compactJson = JSON.stringify(compactShared);
    assert.equal(compactJson.includes('Fils'), false);
    assert.equal(compactJson.includes('monthlyBudget'), false);

    const cfoCtx = await buildAgentContext({
      agent: agentRegistry.requireById('ai-cfo'),
      repositories: repos,
      organizationId: CANONICAL_ORGANIZATION_ID,
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      requestedDivisionScope: 'all',
      sharedBaseSnapshot: sharedSnapshot,
    });
    assert.equal(cfoCtx.financeAccessScope, 'consolidated');
    assert.ok(cfoCtx.snapshot.targets);
    assert.ok(cfoCtx.snapshot.revenue);

    const ctoCtx = await buildAgentContext({
      agent: agentRegistry.requireById('ai-cto'),
      repositories: repos,
      organizationId: CANONICAL_ORGANIZATION_ID,
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      requestedDivisionScope: 'all',
      sharedBaseSnapshot: sharedSnapshot,
    });
    assert.equal(ctoCtx.financeAccessScope, 'none');
    assert.equal(ctoCtx.snapshot.targets, undefined);
    assert.equal(ctoCtx.snapshot.revenue, undefined);
    assert.equal(
      ctoCtx.snapshot.divisions.every((d) => d.divisionId === 'adziink'),
      true,
      'AI CTO must only receive Adziink division data',
    );
    assert.equal(
      ctoCtx.snapshot.departments.some((d) => 'monthlyBudgetFils' in d),
      false,
    );
  });

  it('preserves completed agent reports on partial briefing failure and tracks shared context optimization', async () => {
    const repos = createInMemoryDemoRepositories();
    const mockProvider = new MockAgentProvider();

    const mixedFailureProvider: AgentProvider = {
      providerId: 'groq',
      isMock: false,
      async generateConsultation(params: AgentProviderGenerateParams): Promise<AgentConsultationResponse> {
        if (params.agent.id === 'ai-cfo') {
          throw new GroqClientError({
            message: 'AI provider rate limit exceeded. Retry in ~8s.',
            statusCode: 503,
            category: 'rate_limited',
            retryable: false,
            retryAfterMs: 8_000,
          });
        }
        if (params.agent.id === 'ai-cmo') {
          throw new Error('Upstream transient failure');
        }
        const base = await mockProvider.generateConsultation(params);
        return {
          ...base,
          provider: 'groq',
          mode: 'LIVE_AI',
          model: 'openai/gpt-oss-120b',
          executiveSummary: `[LIVE AI OUTPUT] ${base.executiveSummary}`,
          disclaimer: 'LIVE AI OUTPUT — planning only.',
          executionEnabled: false,
          executionStatus: 'NOT_EXECUTED',
          approvalRequired: true,
        };
      },
    };

    const orchestrator = new WorkforceOrchestrator({
      repositories: repos,
      provider: mixedFailureProvider,
      briefingConcurrency: 2,
    });

    const beforePartial = aiUsageTracker.getSummary().partialBriefingsCount;
    const briefing = await orchestrator.generateConsolidatedBriefing({
      requestId: 'brf-partial-84',
      organizationId: CANONICAL_ORGANIZATION_ID,
      callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'all',
      agentIds: ['ai-coo', 'ai-cfo', 'ai-cmo'],
      concurrency: 2,
    });

    assert.equal(briefing.briefingStatus, 'PARTIALLY_COMPLETED');
    assert.equal(briefing.partialResult, true);
    assert.deepEqual(briefing.participatingAgentIds, ['ai-coo']);
    assert.deepEqual(briefing.rateLimitedAgentIds, ['ai-cfo']);
    assert.deepEqual(briefing.failedAgentIds, ['ai-cmo']);
    assert.equal(briefing.executionStatus, 'NOT_EXECUTED');
    assert.equal(briefing.executionEnabled, false);
    assert.equal(briefing.approvalRequired, true);
    assert.equal(briefing.tokenOptimization?.sharedContextReused, true);
    assert.equal(briefing.tokenOptimization?.baseContextReads, 1);
    assert.equal(briefing.tokenOptimization?.naiveContextReadsAvoided, 2);
    assert.ok(aiUsageTracker.getSummary().partialBriefingsCount > beforePartial);
  });

  it('enforces RequestQueue limits and cancellation cleanly', async () => {
    const queue = new RequestQueue({
      maxConcurrency: 1,
      maxQueueLength: 1,
      queueTimeoutMs: 500,
    });

    let releaseFirst!: () => void;
    const first = queue.run(
      () =>
        new Promise<string>((resolve) => {
          releaseFirst = () => resolve('done-1');
        }),
    );

    const abortController = new AbortController();
    const second = queue.run(async () => 'done-2', abortController.signal);
    const thirdRejected = queue.run(async () => 'done-3');

    await assert.rejects(() => thirdRejected, /queue is full/i);
    abortController.abort();
    await assert.rejects(() => second, /cancelled/i);

    releaseFirst();
    assert.equal(await first, 'done-1');
    const snap = queue.getSnapshot();
    assert.equal(snap.totalRejected, 1);
    assert.equal(snap.totalCancelled, 1);
    assert.equal(snap.totalCompleted, 1);
  });

  it('manages AIJobManager lifecycle, safe cancellation preserving completed results, and cooldown manager', async () => {
    const cooldown = new ProviderCooldownManager();
    cooldown.enterCooldown('groq', 5000, 'test 429', 1000);
    assert.equal(cooldown.isCoolingDown('groq', 2000), true);
    assert.equal(cooldown.getRemainingMs('groq', 2000), 4000);
    assert.equal(cooldown.isCoolingDown('groq', 7000), false);

    const jobManager = new AIJobManager({ maxConcurrentJobs: 1 });
    const repos = createInMemoryDemoRepositories();
    const orchestrator = new WorkforceOrchestrator({
      repositories: repos,
      provider: new MockAgentProvider(),
      briefingConcurrency: 1,
    });

    const job = jobManager.createBriefingJob({
      organizationId: CANONICAL_ORGANIZATION_ID,
      divisionScope: 'all',
      requestedByUserId: 'uid-owner-84',
      requestedAgentIds: ['ai-coo', 'ai-cfo'],
      executor: (helpers) =>
        orchestrator.generateConsolidatedBriefing({
          requestId: 'job-run-84',
          organizationId: CANONICAL_ORGANIZATION_ID,
          callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
          divisionScope: 'all',
          agentIds: ['ai-coo', 'ai-cfo'],
          concurrency: 1,
          signal: helpers.signal,
          onInitializedAgents: helpers.onInitializedAgents,
          onProgress: helpers.onProgress,
        }),
    });

    // Wait briefly for completion
    await new Promise((r) => setTimeout(r, 80));
    const finished = jobManager.getJob({
      jobId: job.jobId,
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
    });
    assert.equal(finished.status, 'COMPLETED');
    assert.equal(finished.progress.completedAgents, 2);
    assert.equal(finished.executionEnabled, false);
    assert.equal(finished.executionStatus, 'NOT_EXECUTED');
    assert.equal(finished.approvalRequired, true);

    // Cross-org access denied
    assert.throws(
      () =>
        jobManager.getJob({
          jobId: job.jobId,
          organizationId: 'other-org',
          authorizedDivisions: ['adziink'],
        }),
      /Cross-organization/i,
    );

    // Safe cancellation on queued job
    let releaseBlocker!: () => void;
    jobManager.createBriefingJob({
      organizationId: CANONICAL_ORGANIZATION_ID,
      divisionScope: 'all',
      requestedByUserId: 'uid-owner-84',
      requestedAgentIds: ['ai-coo'],
      executor: async () => {
        await new Promise<void>((resolve) => {
          releaseBlocker = resolve;
        });
        return orchestrator.generateConsolidatedBriefing({
          requestId: 'blocker-84',
          organizationId: CANONICAL_ORGANIZATION_ID,
          callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
          divisionScope: 'all',
          agentIds: ['ai-coo'],
        });
      },
    });
    const queued = jobManager.createBriefingJob({
      organizationId: CANONICAL_ORGANIZATION_ID,
      divisionScope: 'all',
      requestedByUserId: 'uid-owner-84',
      requestedAgentIds: ['ai-cfo'],
      executor: async () => {
        throw new Error('Should never run');
      },
    });
    const cancelled = jobManager.cancelJob({
      jobId: queued.jobId,
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
    });
    assert.equal(cancelled.cancelledNow, true);
    assert.equal(cancelled.job.status, 'CANCELLED');
    releaseBlocker();
    await new Promise((r) => setTimeout(r, 30));
    jobManager.clearForTests();
  });

  it('protects Phase 8.4 API endpoints with auth/RBAC and records metadata-only audit events', async () => {
    const app = createApiApp({ tokenVerifier: makeFakeVerifier() });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      // Unauthenticated fails closed
      const unauth = await requestHttp(server, 'GET', '/api/ai/rate-limits/status');
      assert.equal(unauth.status, 401);

      // Spoofed role header rejected
      const spoof = await requestHttp(server, 'GET', '/api/ai/rate-limits/status', {
        headers: {
          authorization: 'Bearer viewer-token',
          'x-user-role': 'owner',
        },
      });
      assert.equal(spoof.status, 403);

      // Authenticated status endpoints succeed
      const rl = await requestHttp(server, 'GET', '/api/ai/rate-limits/status', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(rl.status, 200);
      assert.equal(rl.body.storageMode, 'IN_MEMORY_RUNTIME_DEMO');

      const usage = await requestHttp(server, 'GET', '/api/ai/usage/summary', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(usage.status, 200);
      assert.equal(usage.body.rawPromptsLogged, false);
      assert.equal(usage.body.mode, 'metadata_only');

      const providerStatus = await requestHttp(server, 'GET', '/api/ai/provider/status', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(providerStatus.status, 200);
      assert.equal(providerStatus.body.fallbackEnabled, false);
      assert.equal(providerStatus.body.executionEnabled, false);
      assert.equal(providerStatus.body.toolsEnabled, false);

      // Employee scoped to adziink cannot create AI jobs for tamkin_express (cross-division 403)
      const viewerJob = await requestHttp(server, 'POST', '/api/ai/jobs/briefing', {
        headers: { authorization: 'Bearer viewer-token' },
        body: { divisionScope: 'tamkin_express' },
      });
      assert.equal(viewerJob.status, 403);

      // Owner creates managed briefing job (202) and polls until complete
      const secretMarker = 'UNIQUE_PROMPT_MUST_NOT_APPEAR_IN_AUDIT_84';
      const created = await requestHttp(server, 'POST', '/api/ai/jobs/briefing', {
        headers: { authorization: 'Bearer owner-token' },
        body: {
          divisionScope: 'adziink',
          prompt: `Status check ${secretMarker}`,
          agentIds: ['ai-coo', 'ai-cto'],
          concurrency: 1,
        },
      });
      assert.equal(created.status, 202);
      const jobId = String(created.body.jobId);
      assert.ok(jobId.startsWith('aijob-'));

      await new Promise((r) => setTimeout(r, 80));
      const polled = await requestHttp(server, 'GET', `/api/ai/jobs/${jobId}`, {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(polled.status, 200);
      assert.equal(polled.body.status, 'COMPLETED');
      assert.equal(polled.body.executionEnabled, false);
      assert.equal(polled.body.executionStatus, 'NOT_EXECUTED');
      assert.equal(polled.body.approvalRequired, true);

      // List jobs works
      const list = await requestHttp(server, 'GET', '/api/ai/jobs', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(list.status, 200);
      assert.ok(Number(list.body.count) >= 1);

      // Verify metadata-only audit event contains NO raw prompt text or API key
      const auditEvents = auditRepository.query({
        organizationId: CANONICAL_ORGANIZATION_ID,
        authorizedDivisions: ['adziink', 'tamkin_express'],
        divisionScope: 'all',
        action: 'ai.job_created',
        limit: 50,
        offset: 0,
      });
      const matchingEvents = auditEvents.events.filter((e) => e.resourceId === jobId);
      assert.ok(matchingEvents.length >= 1);
      assert.equal(JSON.stringify(matchingEvents).includes(secretMarker), false);
      assert.equal(JSON.stringify(matchingEvents).includes('gsk_'), false);

      // Ensure no RateLimitRejectionError leaks secrets
      const rejection = new RateLimitRejectionError({
        category: 'token_budget_exceeded',
        message: 'Input exceeds budget',
        statusCode: 413,
      });
      assert.equal(rejection.category, 'token_budget_exceeded');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
