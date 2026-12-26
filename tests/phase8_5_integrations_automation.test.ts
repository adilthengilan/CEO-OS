import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { createApiApp } from '../server/src/app';
import { auditRepository } from '../server/src/core/audit/auditService';
import type { TokenVerifier } from '../server/src/core/auth/firebaseTokenVerifier';
import {
  createAutomationSubsystem,
  evaluateConditions,
} from '../server/src/core/automation';
import {
  DisconnectedCredentialProvider,
  HmacSha256WebhookVerifier,
  INTEGRATION_CATALOG,
  SimulatedWebhookProcessor,
  createIntegrationSubsystem,
  redactCredentialFields,
} from '../server/src/core/integrations';
import type { AuthenticatedContext, VerifiedTokenClaims } from '../server/src/types/api';

const ORG_ID = 'org_ceo_os_dev';
const OTHER_ORG_ID = 'org_other_tenant';

function makeAuth(overrides: Partial<AuthenticatedContext> = {}): AuthenticatedContext {
  return {
    authenticated: true,
    authMode: 'test-verified-token',
    actorId: 'usr-owner-1',
    uid: 'usr-owner-1',
    displayName: 'Tariq Al-Mansoori',
    role: 'owner',
    organizationId: ORG_ID,
    allowedDivisions: ['adziink', 'tamkin_express'],
    accountStatus: 'active',
    ...overrides,
  };
}

function makeFakeVerifier(): TokenVerifier {
  const map: Record<string, VerifiedTokenClaims> = {
    'owner-token': {
      uid: 'usr-owner-1',
      email: 'owner@adziink.test',
      emailVerified: true,
      displayName: 'Owner Demo',
      organizationId: ORG_ID,
      role: 'owner',
      allowedDivisions: ['adziink', 'tamkin_express'],
      accountStatus: 'active',
    },
    'lead-adziink-token': {
      uid: 'usr-lead-adziink',
      email: 'lead@adziink.test',
      emailVerified: true,
      displayName: 'Adziink Lead',
      organizationId: ORG_ID,
      role: 'department_lead',
      allowedDivisions: ['adziink'],
      accountStatus: 'active',
    },
    'employee-token': {
      uid: 'usr-emp-1',
      email: 'emp@adziink.test',
      emailVerified: true,
      displayName: 'Employee Demo',
      organizationId: ORG_ID,
      role: 'employee',
      allowedDivisions: ['adziink'],
      accountStatus: 'active',
    },
    'analyst-token': {
      uid: 'usr-analyst-1',
      email: 'analyst@adziink.test',
      emailVerified: true,
      displayName: 'Analyst Demo',
      organizationId: ORG_ID,
      role: 'analyst',
      allowedDivisions: ['adziink'],
      accountStatus: 'active',
    },
  };
  return {
    async verifyIdToken(idToken: string): Promise<VerifiedTokenClaims> {
      const claim = map[idToken];
      if (!claim) {
        throw new Error('Invalid token');
      }
      return claim;
    },
  };
}

async function requestHttp(
  server: http.Server,
  method: string,
  path: string,
  options?: { headers?: Record<string, string>; body?: unknown },
): Promise<{ status: number; body: Record<string, any> }> {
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
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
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

describe('Phase 8.5 — Integration & Automation Framework', () => {
  it('registers all 15 catalog providers, discovers capabilities, and never claims CONNECTED', async () => {
    const subsystem = createIntegrationSubsystem();
    assert.equal(subsystem.registry.size(), 15);
    assert.equal(INTEGRATION_CATALOG.length, 15);

    for (const provider of subsystem.registry.list()) {
      assert.equal(provider.metadata.liveApiImplemented, false);
      assert.equal(provider.metadata.externalExecutionEnabled, false);
      assert.notEqual(provider.metadata.defaultStatus, 'CONNECTED');
    }

    assert.ok(subsystem.registry.listByCategory('communication').length === 4);
    assert.ok(subsystem.registry.listByCategory('productivity').length === 4);
    assert.ok(subsystem.registry.listByCategory('business_operations').length === 5);
    assert.ok(subsystem.registry.listByCategory('automation').length === 2);

    const emailProviders = subsystem.registry.findByCapability('send_email');
    assert.ok(emailProviders.length >= 3);

    const summary = await subsystem.healthService.getStatusSummary(ORG_ID, 'all');
    assert.equal(summary.liveConnectedCount, 0);
    assert.equal(summary.countsByStatus.CONNECTED, 0);
    assert.equal(summary.externalExecutionEnabled, false);
    assert.equal(summary.providers.length, 15);
  });

  it('keeps credentials disconnected and redacts secrets/tokens/OAuth codes', async () => {
    const creds = new DisconnectedCredentialProvider();
    assert.equal(await creds.hasCredential('gmail', { organizationId: ORG_ID, divisionScope: 'adziink' }), false);
    assert.equal(await creds.getCredentialMetadata('gmail', { organizationId: ORG_ID, divisionScope: 'adziink' }), null);
    const reqDesc = creds.describeRequiredAuth('gmail', 'oauth2', ['VITE_LEAKED_KEY', 'SERVER_OAUTH_ID']);
    assert.equal(reqDesc.viteEnvAllowed, false);
    assert.equal(reqDesc.frontendExposureAllowed, false);
    assert.equal(reqDesc.connected, false);
    assert.deepEqual(reqDesc.requiredConfigKeys, ['SERVER_OAUTH_ID']);
    assert.equal((await creds.rotateReference('gmail', { organizationId: ORG_ID, divisionScope: 'adziink', ownerRole: 'owner' })).rotated, false);

    const redacted = redactCredentialFields({
      to: 'client@example.com',
      apiKey: 'sk-super-secret-value',
      oauth_code: '4/0AX4XfWh-secret',
      webhookSecret: 'whsec_123456',
      note: 'Bearer eyJhbGciOiJIUzI1NiJ9.abcdefghi.jklmnopqr and gsk_1234567890abcdef',
    });
    assert.equal(redacted.to, 'client@example.com');
    assert.equal(redacted.apiKey, '[REDACTED]');
    assert.equal(redacted.oauth_code, '[REDACTED]');
    assert.equal(redacted.webhookSecret, '[REDACTED]');
    assert.equal(String(redacted.note).includes('gsk_1234567890abcdef'), false);
    assert.equal(String(redacted.note).includes('eyJhbGciOiJIUzI1NiJ9'), false);
  });

  it('enforces HMAC-SHA256 webhook signature, timestamp tolerance, replay protection, idempotency, and org isolation', () => {
    const verifier = new HmacSha256WebhookVerifier();
    const processor = new SimulatedWebhookProcessor({ verifier, toleranceSeconds: 300 });
    const secret = 'local-test-signing-key-only';
    const nowMs = 1_700_000_000_000;
    const ts = String(Math.floor(nowMs / 1000));
    const payload = { leadName: 'Acme UAE', secret: 'must-redact' };
    const rawBody = JSON.stringify(payload);
    const validSig = verifier.sign(secret, ts, rawBody);

    // Invalid signature rejected
    const badSig = processor.verifyInbound({
      input: {
        providerId: 'webhooks',
        organizationId: ORG_ID,
        divisionId: 'adziink',
        eventId: 'evt-1',
        eventType: 'lead.created',
        idempotencyKey: 'idem-1',
        timestampHeader: ts,
        signatureHeader: 'sha256=deadbeef',
        rawBody,
        payload,
      },
      expectedOrganizationId: ORG_ID,
      signingSecret: secret,
      nowMs,
    });
    assert.equal(badSig.accepted, false);
    assert.equal(badSig.status, 'INVALID_SIGNATURE');
    assert.equal(badSig.mutatedCompanyData, false);
    assert.equal(badSig.sanitizedPayload.secret, '[REDACTED]');

    // Expired timestamp rejected
    const expired = processor.verifyInbound({
      input: {
        providerId: 'webhooks',
        organizationId: ORG_ID,
        divisionId: 'adziink',
        eventId: 'evt-2',
        eventType: 'lead.created',
        idempotencyKey: 'idem-2',
        timestampHeader: String(Math.floor(nowMs / 1000) - 999),
        signatureHeader: validSig,
        rawBody,
        payload,
      },
      expectedOrganizationId: ORG_ID,
      signingSecret: secret,
      nowMs,
    });
    assert.equal(expired.accepted, false);
    assert.equal(expired.status, 'EXPIRED_TIMESTAMP');

    // Cross-org rejected
    const crossOrg = processor.verifyInbound({
      input: {
        providerId: 'webhooks',
        organizationId: OTHER_ORG_ID,
        divisionId: 'adziink',
        eventId: 'evt-3',
        eventType: 'lead.created',
        idempotencyKey: 'idem-3',
        timestampHeader: ts,
        signatureHeader: validSig,
        rawBody,
        payload,
      },
      expectedOrganizationId: ORG_ID,
      signingSecret: secret,
      nowMs,
    });
    assert.equal(crossOrg.accepted, false);
    assert.equal(crossOrg.status, 'CROSS_ORG_DENIED');

    // Valid event accepted (SIMULATED)
    const ok = processor.verifyInbound({
      input: {
        providerId: 'webhooks',
        organizationId: ORG_ID,
        divisionId: 'adziink',
        eventId: 'evt-4',
        eventType: 'lead.created',
        idempotencyKey: 'idem-4',
        timestampHeader: ts,
        signatureHeader: validSig,
        rawBody,
        payload,
      },
      expectedOrganizationId: ORG_ID,
      signingSecret: secret,
      nowMs,
    });
    assert.equal(ok.accepted, true);
    assert.equal(ok.duplicate, false);
    assert.equal(ok.status, 'ACCEPTED_SIMULATED');

    // Duplicate idempotency key deduplicated
    const dup = processor.verifyInbound({
      input: {
        providerId: 'webhooks',
        organizationId: ORG_ID,
        divisionId: 'adziink',
        eventId: 'evt-4',
        eventType: 'lead.created',
        idempotencyKey: 'idem-4',
        timestampHeader: ts,
        signatureHeader: validSig,
        rawBody,
        payload,
      },
      expectedOrganizationId: ORG_ID,
      signingSecret: secret,
      nowMs,
    });
    assert.equal(dup.accepted, true);
    assert.equal(dup.duplicate, true);
    assert.equal(dup.status, 'DUPLICATE_IDEMPOTENT');

    // Same signature reused with different idempotency key blocked as replay
    const replay = processor.verifyInbound({
      input: {
        providerId: 'webhooks',
        organizationId: ORG_ID,
        divisionId: 'adziink',
        eventId: 'evt-5',
        eventType: 'lead.created',
        idempotencyKey: 'idem-5',
        timestampHeader: ts,
        signatureHeader: validSig,
        rawBody,
        payload,
      },
      expectedOrganizationId: ORG_ID,
      signingSecret: secret,
      nowMs,
    });
    assert.equal(replay.accepted, false);
    assert.equal(replay.status, 'REPLAY_DETECTED');
  });

  it('executes adapters strictly in DRY_RUN/SIMULATED with zero real network calls', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('REAL_NETWORK_CALL_FORBIDDEN_IN_PHASE_8_5');
    }) as typeof fetch;

    try {
      const subsystem = createIntegrationSubsystem();

      // Unapproved write blocked
      await assert.rejects(
        () =>
          subsystem.executionService.executeDryRun({
            requestId: 'req-unapproved',
            organizationId: ORG_ID,
            divisionScope: 'adziink',
            providerId: 'gmail',
            operation: 'send_email',
            actorId: 'usr-owner-1',
            actorRole: 'owner',
            approvedByHuman: false,
            payload: { to: 'client@example.com', subject: 'Hello', api_key: 'sk-leak' },
            dryRun: true,
          }),
        /requires human approval/i,
      );

      // Approved DRY_RUN succeeds locally with SIMULATED result and redacted payload
      const result = await subsystem.executionService.executeDryRun({
        requestId: 'req-approved',
        organizationId: ORG_ID,
        divisionScope: 'tamkin_express',
        providerId: 'accounting-invoicing',
        operation: 'generate_invoice_draft',
        actorId: 'usr-owner-1',
        actorRole: 'owner',
        approvedByHuman: true,
        payload: { amountAed: 15000, clientToken: 'secret-tok' },
        dryRun: true,
      });
      assert.equal(result.executionMode, 'DRY_RUN');
      assert.equal(result.simulationStatus, 'SIMULATED');
      assert.equal(result.realNetworkCallExecuted, false);
      assert.equal(result.externalMutationPerformed, false);
      assert.equal(result.sanitizedPayload.clientToken, '[REDACTED]');
      assert.equal(result.simulatedResponse.currency, 'AED');
      assert.equal(result.simulatedResponse.issuedToClient, false);

      // Live execution flag rejected
      await assert.rejects(
        () =>
          subsystem.executionService.executeDryRun({
            requestId: 'req-live',
            organizationId: ORG_ID,
            divisionScope: 'adziink',
            providerId: 'webhooks',
            operation: 'trigger_approved_webhook',
            actorId: 'usr-owner-1',
            actorRole: 'owner',
            approvedByHuman: true,
            payload: {},
            dryRun: false as unknown as true,
          }),
        /Live external execution is disabled/i,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('validates automations, evaluates conditions, enforces human-only approval, and runs DRY_RUN safely', async () => {
    const intSub = createIntegrationSubsystem();
    const autoSub = createAutomationSubsystem({
      registry: intSub.registry,
      integrationExecution: intSub.executionService,
      seedOrganizationIds: [],
    });
    const owner = makeAuth();
    const employee = makeAuth({ actorId: 'usr-emp', role: 'employee', allowedDivisions: ['adziink'] });
    const otherOrgOwner = makeAuth({ organizationId: OTHER_ORG_ID });

    // Rejects live/autonomous flag
    assert.throws(
      () =>
        autoSub.engine.create(owner, {
          name: 'Bad Live Auto',
          description: 'Should fail validation immediately.',
          divisionScope: 'adziink',
          responsibleDivision: 'adziink',
          department: 'sales',
          ownerName: 'Tariq',
          trigger: { type: 'manual', description: 'Manual' },
          conditions: [],
          actions: [{ type: 'prepare_email_draft', title: 'Draft', payloadTemplate: {} }],
          liveExecutionEnabled: true,
        }),
      /cannot be enabled/i,
    );

    // Rejects unknown provider
    assert.throws(
      () =>
        autoSub.engine.create(owner, {
          name: 'Bad Provider Auto',
          description: 'Targets unregistered provider.',
          divisionScope: 'adziink',
          responsibleDivision: 'adziink',
          department: 'sales',
          ownerName: 'Tariq',
          trigger: { type: 'manual', description: 'Manual' },
          conditions: [],
          actions: [
            {
              type: 'prepare_email_draft',
              title: 'Draft',
              targetProviderId: 'nonexistent-provider',
              payloadTemplate: {},
            },
          ],
        }),
      /unknown integration provider/i,
    );

    // Condition evaluation check
    const condEval = evaluateConditions(
      [
        { field: 'division', operator: 'equals', value: 'adziink' },
        { field: 'deal_value', operator: 'gte', value: 25000 },
      ],
      { division: 'adziink', deal_value: 30000 },
    );
    assert.equal(condEval.allMatched, true);

    const created = autoSub.engine.create(owner, {
      name: 'Qualified Lead Follow-Up',
      description: 'Draft email and WhatsApp proposal on high-value leads.',
      divisionScope: 'adziink',
      responsibleDivision: 'adziink',
      department: 'sales',
      ownerName: 'Tariq Al-Mansoori',
      trigger: { type: 'new_lead_created', description: 'On new lead' },
      conditions: [
        { field: 'division', operator: 'equals', value: 'adziink' },
        { field: 'deal_value', operator: 'gte', value: 25000 },
      ],
      actions: [
        {
          type: 'prepare_email_draft',
          title: 'Send intro email draft',
          payloadTemplate: { subject: 'Welcome to Adziink' },
        },
        {
          type: 'prepare_whatsapp_draft',
          title: 'Prepare WhatsApp update',
          payloadTemplate: { template: 'intro_v1' },
        },
      ],
    });
    assert.equal(created.state, 'DRAFT');
    assert.equal(created.liveExecutionEnabled, false);
    assert.equal(created.autonomousExecutionEnabled, false);

    // Cross-org isolation
    assert.throws(() => autoSub.engine.getById(otherOrgOwner, created.automationId), /not found/i);

    // Submit & enforce human-only approval
    const submitted = autoSub.engine.submitForApproval(owner, created.automationId);
    assert.equal(submitted.state, 'PENDING_APPROVAL');

    assert.throws(
      () => autoSub.engine.approve(owner, created.automationId, { actorType: 'AI' }),
      /AI agents are strictly forbidden/i,
    );
    assert.throws(
      () => autoSub.engine.approve(employee, created.automationId),
      /does not hold required permission/i,
    );

    const active = autoSub.engine.approve(owner, created.automationId, { activate: true });
    assert.equal(active.state, 'ACTIVE');
    assert.equal(active.liveExecutionEnabled, false);

    // Non-matching dry run skips actions
    const skipped = await autoSub.engine.runDryRun({
      auth: owner,
      automationId: created.automationId,
      requestId: 'req-skip',
      triggerContext: { division: 'adziink', deal_value: 5000 },
      humanApprovedForRun: true,
    });
    assert.equal(skipped.status, 'SKIPPED_CONDITIONS');
    assert.equal(skipped.proposals.length, 0);
    assert.equal(skipped.realExternalActionsExecuted, 0);

    // Matching dry run produces SIMULATED proposals with zero external mutations
    const ran = await autoSub.engine.runDryRun({
      auth: owner,
      automationId: created.automationId,
      requestId: 'req-run',
      triggerContext: { division: 'adziink', deal_value: 45000 },
      humanApprovedForRun: true,
    });
    assert.equal(ran.mode, 'DRY_RUN');
    assert.equal(ran.status, 'SIMULATED');
    assert.equal(ran.proposals.length, 2);
    assert.equal(ran.realExternalActionsExecuted, 0);
    assert.ok(ran.proposals.every((p) => p.simulationStatus === 'SIMULATED' && p.executionMode === 'DRY_RUN'));

    // Pause & Disable lifecycle
    const paused = autoSub.engine.pause(owner, created.automationId);
    assert.equal(paused.state, 'PAUSED');
    const disabled = autoSub.engine.disable(owner, created.automationId);
    assert.equal(disabled.state, 'DISABLED');
    await assert.rejects(
      () =>
        autoSub.engine.runDryRun({
          auth: owner,
          automationId: created.automationId,
          requestId: 'req-disabled',
        }),
      /Disabled automations/i,
    );
  });

  it('protects all Phase 8.5 API endpoints with auth, RBAC, org/division isolation, and audit logs', async () => {
    const app = createApiApp({ tokenVerifier: makeFakeVerifier() });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      // Unauthenticated fails closed
      assert.equal((await requestHttp(server, 'GET', '/api/integrations')).status, 401);
      assert.equal((await requestHttp(server, 'GET', '/api/automations')).status, 401);

      // Spoofed header rejected
      assert.equal(
        (
          await requestHttp(server, 'GET', '/api/integrations/status', {
            headers: { authorization: 'Bearer analyst-token', 'x-user-role': 'owner' },
          })
        ).status,
        403,
      );

      // Integrations status & catalog (route ordering verified — status is NOT shadowed by :providerId)
      const statusRes = await requestHttp(server, 'GET', '/api/integrations/status', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.body.totalProviders, 15);
      assert.equal(statusRes.body.liveConnectedCount, 0);

      const detailRes = await requestHttp(server, 'GET', '/api/integrations/gmail', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(detailRes.status, 200);
      assert.equal(detailRes.body.providerId, 'gmail');
      assert.equal(detailRes.body.connection.liveConnected, false);

      const capsRes = await requestHttp(server, 'GET', '/api/integrations/gmail/capabilities', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(capsRes.status, 200);
      assert.equal(capsRes.body.simulatedOnly, true);

      // Employee cannot test connection; owner succeeds in SIMULATED mode
      assert.equal(
        (
          await requestHttp(server, 'POST', '/api/integrations/gmail/test', {
            headers: { authorization: 'Bearer employee-token' },
            body: { divisionScope: 'adziink' },
          })
        ).status,
        403,
      );
      const testRes = await requestHttp(server, 'POST', '/api/integrations/gmail/test', {
        headers: { authorization: 'Bearer owner-token' },
        body: { divisionScope: 'adziink' },
      });
      assert.equal(testRes.status, 200);
      assert.equal(testRes.body.mode, 'SIMULATED');
      assert.equal(testRes.body.liveApiReachable, false);

      // Cross-division denied for adziink-only lead
      assert.equal(
        (
          await requestHttp(server, 'GET', '/api/integrations?divisionScope=tamkin_express', {
            headers: { authorization: 'Bearer lead-adziink-token' },
          })
        ).status,
        403,
      );

      // Webhook simulator: invalid signature fails cleanly & records audit failure
      const whFail = await requestHttp(server, 'POST', '/api/integrations/webhooks/simulate', {
        headers: { authorization: 'Bearer owner-token' },
        body: {
          divisionId: 'adziink',
          eventType: 'lead.created',
          simulateInvalidSignature: true,
          payload: { webhookSecret: 'must-not-log', lead: 'Demo' },
        },
      });
      assert.equal(whFail.status, 400);
      assert.equal(whFail.body.status, 'INVALID_SIGNATURE');
      assert.equal(whFail.body.sanitizedPayload.webhookSecret, '[REDACTED]');

      // Automations full lifecycle over HTTP
      const createRes = await requestHttp(server, 'POST', '/api/automations', {
        headers: { authorization: 'Bearer owner-token' },
        body: {
          name: 'HTTP Test Automation',
          description: 'End-to-end API test automation draft.',
          divisionScope: 'adziink',
          responsibleDivision: 'adziink',
          department: 'sales',
          ownerName: 'Owner Demo',
          trigger: { type: 'manual', description: 'Manual run' },
          conditions: [{ field: 'division', operator: 'equals', value: 'adziink' }],
          actions: [
            {
              type: 'prepare_webhook_execution_request',
              title: 'Stage webhook envelope',
              payloadTemplate: { eventType: 'demo.test', token: 'secret-token-value' },
            },
          ],
        },
      });
      assert.equal(createRes.status, 201);
      const automationId = String(createRes.body.automationId);

      // PATCH draft
      const patchRes = await requestHttp(server, 'PATCH', `/api/automations/${automationId}`, {
        headers: { authorization: 'Bearer owner-token' },
        body: { name: 'HTTP Test Automation Updated' },
      });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.name, 'HTTP Test Automation Updated');

      // Submit
      assert.equal(
        (
          await requestHttp(server, 'POST', `/api/automations/${automationId}/submit`, {
            headers: { authorization: 'Bearer owner-token' },
          })
        ).status,
        200,
      );

      // AI self-approval rejected via HTTP
      assert.equal(
        (
          await requestHttp(server, 'POST', `/api/automations/${automationId}/approve`, {
            headers: { authorization: 'Bearer owner-token' },
            body: { actorType: 'AI' },
          })
        ).status,
        403,
      );

      // Unauthorized employee approval rejected
      assert.equal(
        (
          await requestHttp(server, 'POST', `/api/automations/${automationId}/approve`, {
            headers: { authorization: 'Bearer employee-token' },
          })
        ).status,
        403,
      );

      // Owner approves & activates (DRY_RUN only)
      const approveRes = await requestHttp(server, 'POST', `/api/automations/${automationId}/approve`, {
        headers: { authorization: 'Bearer owner-token' },
        body: { activate: true },
      });
      assert.equal(approveRes.status, 200);
      assert.equal(approveRes.body.state, 'ACTIVE');
      assert.equal(approveRes.body.liveExecutionEnabled, false);

      // Dry-run
      const dryRunRes = await requestHttp(server, 'POST', `/api/automations/${automationId}/dry-run`, {
        headers: { authorization: 'Bearer owner-token' },
        body: { humanApprovedForRun: true },
      });
      assert.equal(dryRunRes.status, 200);
      assert.equal(dryRunRes.body.mode, 'DRY_RUN');
      assert.equal(dryRunRes.body.realExternalActionsExecuted, 0);

      // History
      const histRes = await requestHttp(server, 'GET', `/api/automations/${automationId}/history`, {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(histRes.status, 200);
      assert.ok(histRes.body.count >= 1);

      // Pause & Disable
      assert.equal(
        (
          await requestHttp(server, 'POST', `/api/automations/${automationId}/pause`, {
            headers: { authorization: 'Bearer owner-token' },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await requestHttp(server, 'POST', `/api/automations/${automationId}/disable`, {
            headers: { authorization: 'Bearer owner-token' },
          })
        ).status,
        200,
      );

      // Confirm AI safety invariants unchanged
      const aiStatus = await requestHttp(server, 'GET', '/api/ai/provider/status', {
        headers: { authorization: 'Bearer owner-token' },
      });
      assert.equal(aiStatus.status, 200);
      assert.equal(aiStatus.body.fallbackEnabled, false);
      assert.equal(aiStatus.body.executionEnabled, false);
      assert.equal(aiStatus.body.toolsEnabled, false);

      // Confirm metadata-only audit events captured without secrets
      const audits = auditRepository.query({
        organizationId: ORG_ID,
        authorizedDivisions: ['adziink', 'tamkin_express'],
        divisionScope: 'all',
        limit: 100,
        offset: 0,
      });
      assert.ok(audits.events.some((e) => e.action === 'integration.connection_test_simulated'));
      assert.ok(audits.events.some((e) => e.action === 'webhook.validation_failed'));
      assert.ok(audits.events.some((e) => e.action === 'automation.created' && e.resourceId === automationId));
      assert.ok(audits.events.some((e) => e.action === 'automation.approved' && e.resourceId === automationId));
      assert.ok(audits.events.some((e) => e.action === 'automation.dry_run_executed' && e.resourceId === automationId));
      assert.equal(JSON.stringify(audits.events).includes('must-not-log'), false);
      assert.equal(JSON.stringify(audits.events).includes('secret-token-value'), false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
