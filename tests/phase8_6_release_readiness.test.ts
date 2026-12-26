import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import express from 'express';
import { createApiApp } from '../server/src/app';
import { createApiRateLimitMiddleware } from '../server/src/api/middleware/apiRateLimit';
import { errorHandler } from '../server/src/api/middleware/errorHandler';
import { healthRouter } from '../server/src/api/routes/healthRoutes';
import { loadAIConfig } from '../server/src/core/ai/config/AIConfig';
import {
  formatFilsAsExplicitAed,
  formatFinancialContextForLLM,
} from '../server/src/core/ai/context/FinancialContextFormatter';
import { auditRepository } from '../server/src/core/audit/auditService';
import type { TokenVerifier } from '../server/src/core/auth/firebaseTokenVerifier';
import { EXECUTIVE_AGENT_DEFINITIONS } from '../server/src/core/workforce/registry/agentDefinitions';
import { WorkforceOrchestrator } from '../server/src/core/workforce/orchestration/WorkforceOrchestrator';
import { MockAgentProvider } from '../server/src/core/workforce/providers/MockAgentProvider';
import { createInMemoryDemoRepositories } from '../shared/demo/inMemoryRepositories';
import type { VerifiedTokenClaims } from '../server/src/types/api';
import { addFils, filsFromInteger, formatFilsAsAed } from '../shared/domain/money';

const ORG_ID = 'org_ceo_os_dev';

function makeFakeVerifier(): TokenVerifier {
  const claimsMap: Record<string, VerifiedTokenClaims> = {
    'owner-tok': {
      uid: 'u-owner',
      email: 'owner@adziink.test',
      emailVerified: true,
      displayName: 'Owner',
      organizationId: ORG_ID,
      role: 'owner',
      allowedDivisions: ['adziink', 'tamkin_express'],
      accountStatus: 'active',
    },
    'analyst-adziink-tok': {
      uid: 'u-analyst',
      email: 'analyst@adziink.test',
      emailVerified: true,
      displayName: 'Analyst',
      organizationId: ORG_ID,
      role: 'analyst',
      allowedDivisions: ['adziink'],
      accountStatus: 'active',
    },
  };
  return {
    async verifyIdToken(token: string) {
      const c = claimsMap[token];
      if (!c) throw new Error('Invalid token');
      return c;
    },
  };
}

async function requestHttp(
  server: http.Server,
  method: string,
  path: string,
  options?: { headers?: Record<string, string>; body?: unknown },
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Record<string, any> }> {
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const payload = options?.body !== undefined ? JSON.stringify(options.body) : undefined;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          ...(payload
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
            : {}),
          ...(options?.headers ?? {}),
        },
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: raw ? JSON.parse(raw) : {},
          });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('Phase 8.6 — Complete System Hardening & Release Readiness', () => {
  it('hardens GROQ_BASE_URL against insecure non-local HTTP in production and embedded credentials', () => {
    assert.throws(
      () =>
        loadAIConfig({
          NODE_ENV: 'production',
          AI_PROVIDER: 'mock',
          GROQ_BASE_URL: 'http://api.groq.com/openai/v1',
        }),
      /must use https:\/\//i,
    );
    assert.throws(
      () =>
        loadAIConfig({
          NODE_ENV: 'development',
          AI_PROVIDER: 'mock',
          GROQ_BASE_URL: 'https://user:pass@api.groq.com/openai/v1',
        }),
      /embedded credentials/i,
    );
    const localMockCfg = loadAIConfig({
      NODE_ENV: 'test',
      AI_PROVIDER: 'mock',
      GROQ_BASE_URL: 'http://127.0.0.1:4999/v1',
    });
    assert.equal(localMockCfg.groqBaseUrl, 'http://127.0.0.1:4999/v1');
  });

  it('preserves exact integer-fils arithmetic and prevents *Fils leakage in LLM context', () => {
    assert.equal(addFils(filsFromInteger(0), filsFromInteger(0)), 0);
    assert.equal(addFils(filsFromInteger(100), filsFromInteger(-100)), 0);
    assert.equal(addFils(filsFromInteger(150_000), filsFromInteger(250_000)), 400_000);
    assert.equal(formatFilsAsAed(filsFromInteger(400_000)), 'AED 4,000');
    assert.equal(formatFilsAsExplicitAed(0), 'AED 0.00');
    assert.equal(formatFilsAsExplicitAed(-50_000), '-AED 500.00');
    assert.equal(formatFilsAsExplicitAed(null), 'N/A');
    assert.equal(formatFilsAsExplicitAed(undefined), 'N/A');
    assert.equal(formatFilsAsExplicitAed(Number.NaN), 'N/A');

    const llmContext = formatFinancialContextForLLM({
      isDemoData: true,
      revenue: { totalFils: 100_000_000, negativeAdjustmentFils: -25_000, missingFils: null },
    }) as Record<string, any>;

    const serialized = JSON.stringify(llmContext);
    assert.equal(serialized.includes('totalFils'), false);
    assert.equal(serialized.includes('negativeAdjustmentFils'), false);
    assert.equal(llmContext.revenue.totalAed, 'AED 1,000,000.00');
    assert.equal(llmContext.revenue.negativeAdjustmentAed, '-AED 250.00');
    assert.equal(llmContext.revenue.missingAed, 'N/A');
  });

  it('executes all 8 executive workforce agents via mocked provider without autonomous execution', async () => {
    const repos = createInMemoryDemoRepositories();
    const orchestrator = new WorkforceOrchestrator({
      repositories: repos,
      provider: new MockAgentProvider(),
    });
    assert.equal(EXECUTIVE_AGENT_DEFINITIONS.length, 8);

    for (const spec of EXECUTIVE_AGENT_DEFINITIONS) {
      const divisionScope =
        spec.id === 'ai-cto'
          ? 'adziink'
          : spec.id === 'ai-business-setup'
            ? 'tamkin_express'
            : 'all';
      const result = await orchestrator.consultAgent({
        requestId: `req-p86-${spec.id}`,
        agentId: spec.id,
        prompt: 'Provide executive assessment and draft proposals.',
        organizationId: ORG_ID,
        callerAuthorizedDivisions: ['adziink', 'tamkin_express'],
        divisionScope,
      });
      assert.equal(result.agentId, spec.id);
      assert.equal(result.approvalRequired, true);
      assert.equal(result.executionStatus, 'NOT_EXECUTED');
    }
  });

  it('enforces bounded API rate limiting and skips /api/health', async () => {
    const expressApp = express();
    expressApp.use('/api', createApiRateLimitMiddleware({ windowMs: 60_000, maxRequests: 2 }));
    expressApp.use('/api', healthRouter);
    expressApp.get('/api/test-rl/ping', (_req, res) => {
      res.status(200).json({ ok: true });
    });
    expressApp.use('/api', errorHandler);

    const server = await new Promise<http.Server>((resolve) => {
      const s = expressApp.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const p1 = await requestHttp(server, 'GET', '/api/test-rl/ping');
      const p2 = await requestHttp(server, 'GET', '/api/test-rl/ping');
      const p3 = await requestHttp(server, 'GET', '/api/test-rl/ping');
      assert.equal(p1.status, 200);
      assert.equal(p2.status, 200);
      assert.equal(p3.status, 429);
      assert.ok(p3.headers['retry-after']);
      assert.equal(p1.headers['x-ratelimit-limit'], '2');
      assert.equal(p1.headers['x-ratelimit-remaining'], '1');

      // Health remains unthrottled and omits rate-limit headers
      const h1 = await requestHttp(server, 'GET', '/api/health');
      const h2 = await requestHttp(server, 'GET', '/api/health');
      assert.equal(h1.status, 200);
      assert.equal(h2.status, 200);
      assert.equal(h1.headers['x-ratelimit-limit'], undefined);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('verifies CORS strips forbidden override header and end-to-end RBAC/isolation/audit integrity', async () => {
    const prevOrigins = process.env.ALLOWED_ORIGINS;
    process.env.ALLOWED_ORIGINS = 'https://console.adziink.test';

    const app = createApiApp({ tokenVerifier: makeFakeVerifier() });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      // Preflight must NEVER include X-Demo-Workflow-Role
      const preflight = await requestHttp(server, 'OPTIONS', '/api/tasks', {
        headers: { origin: 'https://console.adziink.test' },
      });
      assert.equal(preflight.status, 204);
      const allowHeaders = String(preflight.headers['access-control-allow-headers'] ?? '');
      assert.equal(allowHeaders.toLowerCase().includes('x-demo-workflow-role'), false);

      // Disallowed origin gets no Access-Control-Allow-Origin
      const badOrigin = await requestHttp(server, 'OPTIONS', '/api/tasks', {
        headers: { origin: 'https://evil.example.com' },
      });
      assert.equal(badOrigin.headers['access-control-allow-origin'], undefined);

      // Security headers present on health
      const health = await requestHttp(server, 'GET', '/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.body.phase, 'phase-8.6-release-readiness');
      assert.equal(health.body.capabilities.autonomousExecutionEnabled, false);
      assert.equal(health.body.capabilities.firestoreConfigured, false);
      assert.equal(health.headers['x-content-type-options'], 'nosniff');
      assert.equal(health.headers['cache-control'], 'no-store');

      // Analyst cannot mutate tasks, approve automations, or read audit logs
      assert.equal(
        (
          await requestHttp(server, 'POST', '/api/tasks', {
            headers: { authorization: 'Bearer analyst-adziink-tok' },
            body: { title: 'Blocked', divisionId: 'adziink' },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await requestHttp(server, 'GET', '/api/audit/events', {
            headers: { authorization: 'Bearer analyst-adziink-tok' },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await requestHttp(server, 'GET', '/api/revenue/summary?divisionId=tamkin_express', {
            headers: { authorization: 'Bearer analyst-adziink-tok' },
          })
        ).status,
        403,
      );

      // Owner audit integrity remains VERIFIED
      const auditIntegrity = auditRepository.verifyIntegrity();
      assert.equal(auditIntegrity.valid, true);
      assert.equal(auditIntegrity.invalidCount, 0);
    } finally {
      if (prevOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
      else process.env.ALLOWED_ORIGINS = prevOrigins;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
