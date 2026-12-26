import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { CANONICAL_ORGANIZATION_ID } from '../shared/domain/isolation';
import { createApiApp } from '../server/src/app';
import { loadBackendConfig } from '../server/src/config/env';
import {
  FirebaseAdminTokenVerifier,
  validateDecodedClaims,
} from '../server/src/core/auth/firebaseTokenVerifier';
import {
  assertPermission,
  BACKEND_ROLE_PERMISSIONS,
} from '../server/src/core/permissions/rbacPolicy';
import { WorkflowOrchestrator } from '../server/src/core/workflows/orchestration/WorkflowOrchestrator';
import {
  createDemoWorkflowSeed,
  InMemoryDemoWorkflowRepository,
} from '../server/src/core/workflows/repositories/WorkflowRepository';
import { createInMemoryDemoRepositories } from '../shared/demo/inMemoryRepositories';
import { createDemoDatasetSnapshot } from '../shared/demo/seedDataset';
import { ForbiddenError, UnauthorizedError } from '../server/src/utils/errors';
import { createTestTokenVerifier, TEST_OWNER_CLAIMS } from './testAuthHelper';

async function startTestServer(tokenVerifier?: ReturnType<typeof createTestTokenVerifier>) {
  const app = createApiApp(tokenVerifier ? { tokenVerifier } : {});
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

describe('Phase 8.1 — Firebase Claims Extraction & Fail-Closed Admin Verification', () => {
  it('validates complete claims and rejects missing, invalid, cross-org, or suspended claims', () => {
    const valid = validateDecodedClaims(
      {
        uid: 'uid-ceo-1',
        email: 'ceo@adziinkgroup.example',
        email_verified: true,
        name: 'Tariq Al-Mansoori',
        organizationId: 'org_ceo_os_dev',
        role: 'ceo',
        allowedDivisions: ['adziink', 'tamkin_express'],
        accountStatus: 'active',
      },
      'org_ceo_os_dev',
    );
    assert.equal(valid.uid, 'uid-ceo-1');
    assert.equal(valid.role, 'ceo');
    assert.equal(valid.organizationId, 'org_ceo_os_dev');
    assert.deepEqual(valid.allowedDivisions, ['adziink', 'tamkin_express']);
    assert.equal(valid.accountStatus, 'active');

    // Missing claims fail closed (never defaulted to owner/admin)
    assert.throws(
      () =>
        validateDecodedClaims(
          { uid: 'uid-no-claims', email: 'new@adziinkgroup.example' },
          'org_ceo_os_dev',
        ),
      (err: unknown) => err instanceof ForbiddenError,
    );

    // Missing role fails closed
    assert.throws(
      () =>
        validateDecodedClaims(
          {
            uid: 'uid-no-role',
            organizationId: 'org_ceo_os_dev',
            allowedDivisions: ['adziink'],
            accountStatus: 'active',
          },
          'org_ceo_os_dev',
        ),
      /role claim/,
    );

    // Invalid division fails closed
    assert.throws(
      () =>
        validateDecodedClaims(
          {
            uid: 'uid-bad-div',
            organizationId: 'org_ceo_os_dev',
            role: 'employee',
            allowedDivisions: ['unknown_div'],
            accountStatus: 'active',
          },
          'org_ceo_os_dev',
        ),
      /unsupported division/,
    );

    // Cross-organization mismatch fails closed with 403
    assert.throws(
      () =>
        validateDecodedClaims(
          {
            uid: 'uid-other-org',
            organizationId: 'org_foreign_tenant',
            role: 'owner',
            allowedDivisions: ['adziink', 'tamkin_express'],
            accountStatus: 'active',
          },
          'org_ceo_os_dev',
        ),
      /does not belong/,
    );

    // Suspended or disabled account fails closed
    for (const badStatus of ['suspended', 'disabled', 'pending']) {
      assert.throws(
        () =>
          validateDecodedClaims(
            {
              uid: 'uid-suspended',
              organizationId: 'org_ceo_os_dev',
              role: 'owner',
              allowedDivisions: ['adziink', 'tamkin_express'],
              accountStatus: badStatus,
            },
            'org_ceo_os_dev',
          ),
        /Account access is disabled/,
      );
    }
  });

  it('fails closed in FirebaseAdminTokenVerifier when Auth is unconfigured or token is empty', async () => {
    const prevProject = process.env.FIREBASE_PROJECT_ID;
    const prevGcp = process.env.GOOGLE_CLOUD_PROJECT;
    const prevEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;

    try {
      const cfg = loadBackendConfig({});
      assert.equal(cfg.firebaseAuthConfigured, false);

      const verifier = new FirebaseAdminTokenVerifier();
      await assert.rejects(
        () => verifier.verifyIdToken('   '),
        (err: unknown) => err instanceof UnauthorizedError,
      );
      await assert.rejects(
        () => verifier.verifyIdToken('eyJhbGciOiJSUzI1NiJ9.fake.sig'),
        (err: unknown) => err instanceof UnauthorizedError,
      );
    } finally {
      if (prevProject !== undefined) process.env.FIREBASE_PROJECT_ID = prevProject;
      if (prevGcp !== undefined) process.env.GOOGLE_CLOUD_PROJECT = prevGcp;
      if (prevEmulator !== undefined) process.env.FIREBASE_AUTH_EMULATOR_HOST = prevEmulator;
    }
  });
});

describe('Phase 8.1 — End-to-End Protected API Auth, RBAC, and Isolation', () => {
  it('enforces 401/403 across all 10 security verification scenarios', async () => {
    const verifier = createTestTokenVerifier({
      'tok-owner': { ...TEST_OWNER_CLAIMS, uid: 'uid-owner', role: 'owner' },
      'tok-ceo': { ...TEST_OWNER_CLAIMS, uid: 'uid-ceo', role: 'ceo' },
      'tok-tamkin-lead': {
        ...TEST_OWNER_CLAIMS,
        uid: 'uid-tamkin-lead',
        role: 'department_lead',
        allowedDivisions: ['tamkin_express'],
      },
      'tok-manager': {
        ...TEST_OWNER_CLAIMS,
        uid: 'uid-manager',
        role: 'manager',
        allowedDivisions: ['adziink', 'tamkin_express'],
      },
      'tok-employee': {
        ...TEST_OWNER_CLAIMS,
        uid: 'uid-employee',
        role: 'employee',
        allowedDivisions: ['adziink'],
      },
      'tok-analyst': {
        ...TEST_OWNER_CLAIMS,
        uid: 'uid-analyst',
        role: 'analyst',
        allowedDivisions: ['adziink', 'tamkin_express'],
      },
      'tok-expired': new UnauthorizedError('Authentication token has expired. Please sign in again.'),
      'tok-revoked': new UnauthorizedError('Authentication session has been revoked. Please sign in again.'),
      'tok-missing-claims': new ForbiddenError(
        'Authenticated account is missing a valid role claim.',
      ),
      'tok-cross-org': new ForbiddenError(
        'Authenticated account does not belong to this workspace organization.',
      ),
      'tok-suspended': {
        ...TEST_OWNER_CLAIMS,
        uid: 'uid-suspended',
        accountStatus: 'suspended',
      },
    });

    const srv = await startTestServer(verifier);

    try {
      // 1. /api/health remains public non-secret readiness check
      const healthRes = await fetch(`${srv.baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthBody = await healthRes.text();
      assert.equal(healthBody.includes('BEGIN PRIVATE KEY'), false);
      assert.equal(healthBody.includes('gsk_'), false);

      // 1b. Unauthenticated access rejected with 401 across all protected routes
      const protectedEndpoints: Array<{ method: string; path: string; body?: unknown }> = [
        { method: 'GET', path: '/api/auth/me' },
        { method: 'GET', path: '/api/tasks' },
        { method: 'GET', path: '/api/revenue/summary' },
        { method: 'GET', path: '/api/workforce/agents' },
        { method: 'GET', path: '/api/workflows' },
        { method: 'GET', path: '/api/ai/provider/status' },
        { method: 'GET', path: '/api/ai/usage/summary' },
        { method: 'GET', path: '/api/architecture/readiness' },
        {
          method: 'POST',
          path: '/api/intelligence/request',
          body: { prompt: 'Status check', requestType: 'business_question' },
        },
        {
          method: 'POST',
          path: '/api/workflows/wf-demo-setup-01/approve',
          body: { divisionScope: 'tamkin_express' },
        },
      ];

      for (const ep of protectedEndpoints) {
        const res = await fetch(`${srv.baseUrl}${ep.path}`, {
          method: ep.method,
          headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
          body: ep.body ? JSON.stringify(ep.body) : undefined,
        });
        assert.equal(res.status, 401, `Expected 401 for unauthenticated ${ep.method} ${ep.path}`);
      }

      // 2. Invalid / malformed / expired / revoked tokens rejected with 401
      for (const badAuthHeader of [
        'Basic dXNlcjpwYXNz',
        'Bearer ',
        'Bearer tok-unknown-garbage',
        'Bearer tok-expired',
        'Bearer tok-revoked',
      ]) {
        const res = await fetch(`${srv.baseUrl}/api/tasks`, {
          headers: { Authorization: badAuthHeader },
        });
        assert.equal(res.status, 401, `Expected 401 for auth header "${badAuthHeader}"`);
      }

      // 3. Authenticated user missing custom claims rejected with 403
      const missingClaimsRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer tok-missing-claims' },
      });
      assert.equal(missingClaimsRes.status, 403);

      // 4. Cross-organization access rejected with 403
      const crossOrgTokenRes = await fetch(`${srv.baseUrl}/api/tasks`, {
        headers: { Authorization: 'Bearer tok-cross-org' },
      });
      assert.equal(crossOrgTokenRes.status, 403);

      const crossOrgQueryRes = await fetch(
        `${srv.baseUrl}/api/tasks?organizationId=org_foreign_tenant`,
        { headers: { Authorization: 'Bearer tok-owner' } },
      );
      assert.equal(crossOrgQueryRes.status, 403);

      // 5. Suspended account rejected with 403
      const suspendedRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer tok-suspended' },
      });
      assert.equal(suspendedRes.status, 403);

      // 6. Single-division user isolated strictly to allowed division
      const tamkinAllowed = await fetch(
        `${srv.baseUrl}/api/deals?divisionId=tamkin_express`,
        { headers: { Authorization: 'Bearer tok-tamkin-lead' } },
      );
      assert.equal(tamkinAllowed.status, 200);

      const tamkinBlockedAdziink = await fetch(
        `${srv.baseUrl}/api/deals?divisionId=adziink`,
        { headers: { Authorization: 'Bearer tok-tamkin-lead' } },
      );
      assert.equal(tamkinBlockedAdziink.status, 403);

      const tamkinBlockedAll = await fetch(
        `${srv.baseUrl}/api/deals?divisionId=all`,
        { headers: { Authorization: 'Bearer tok-tamkin-lead' } },
      );
      assert.equal(tamkinBlockedAll.status, 403);

      // 7. RBAC enforcement: Analyst (read-only), Employee (task-only), Manager (no approvals)
      const analystMe = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer tok-analyst' },
      });
      assert.equal(analystMe.status, 200);
      const analystJson = (await analystMe.json()) as {
        user: { role: string; organizationId: string; permissions: string[] };
      };
      assert.equal(analystJson.user.role, 'analyst');
      assert.equal(analystJson.user.organizationId, CANONICAL_ORGANIZATION_ID);
      assert.equal(analystJson.user.permissions.includes('approval:decide'), false);

      const analystMutateTask = await fetch(`${srv.baseUrl}/api/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-analyst',
        },
        body: JSON.stringify({
          title: 'Analyst blocked task',
          divisionId: 'adziink',
          departmentKey: 'technology',
          assigneeName: 'Zaid',
          priority: 'medium',
          deadline: '2026-12-30',
        }),
      });
      assert.equal(analystMutateTask.status, 403);

      // Employee can create task in allowed division (adziink), but cannot create goals or workflows or approve
      const empTaskOk = await fetch(`${srv.baseUrl}/api/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-employee',
        },
        body: JSON.stringify({
          title: 'Employee valid operational task',
          divisionId: 'adziink',
          departmentKey: 'technology',
          assigneeName: 'Zaid',
          priority: 'medium',
          deadline: '2026-12-30',
        }),
      });
      assert.equal(empTaskOk.status, 201);

      const empGoalBlocked = await fetch(`${srv.baseUrl}/api/goals`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-employee',
        },
        body: JSON.stringify({
          title: 'Unauthorized goal',
          divisionId: 'adziink',
          horizon: 'quarterly',
          departmentKey: 'technology',
          unit: 'AED',
          targetValueAed: 50000,
          dueDate: '2026-12-30',
          ownerName: 'Zaid',
        }),
      });
      assert.equal(empGoalBlocked.status, 403);

      // Manager can create workflow draft, cannot approve it (403)
      const mgrCreateWf = await fetch(`${srv.baseUrl}/api/workflows`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-manager',
        },
        body: JSON.stringify({
          title: 'Manager Draft Plan',
          divisionId: 'adziink',
          department: 'technology',
          priority: 'medium',
        }),
      });
      assert.equal(mgrCreateWf.status, 201);
      const mgrWfId = ((await mgrCreateWf.json()) as { data: { workflowId: string } }).data
        .workflowId;

      const mgrSubmit = await fetch(`${srv.baseUrl}/api/workflows/${mgrWfId}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-manager',
        },
        body: JSON.stringify({ divisionScope: 'adziink' }),
      });
      assert.equal(mgrSubmit.status, 200);

      // 8. Client-supplied spoofing headers ignored -> Manager still gets 403 even with x-demo-workflow-role
      const spoofedApprove = await fetch(`${srv.baseUrl}/api/workflows/${mgrWfId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-manager',
          'x-demo-workflow-role': 'ceo_preview',
          'x-user-role': 'owner',
        },
        body: JSON.stringify({ divisionScope: 'adziink' }),
      });
      assert.equal(spoofedApprove.status, 403);

      // Also verify zero public claim-assignment endpoint exists
      const noClaimRoute = await fetch(`${srv.baseUrl}/api/auth/claims`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-employee',
        },
        body: JSON.stringify({ role: 'owner' }),
      });
      assert.equal(noClaimRoute.status, 404);

      // 9. Authorized department_lead (tamkin_express) CANNOT approve adziink workflow, CAN approve tamkin_express workflow
      const leadWrongDivApprove = await fetch(`${srv.baseUrl}/api/workflows/${mgrWfId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-tamkin-lead',
        },
        body: JSON.stringify({ divisionScope: 'adziink' }),
      });
      assert.equal(leadWrongDivApprove.status, 403);

      // Tamkin lead approves seeded pending Tamkin workflow
      const leadOkApprove = await fetch(
        `${srv.baseUrl}/api/workflows/wf-demo-setup-01/approve`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer tok-tamkin-lead',
          },
          body: JSON.stringify({
            divisionScope: 'tamkin_express',
            comments: 'Approved by Tamkin Lead',
          }),
        },
      );
      assert.equal(leadOkApprove.status, 200);
      const approvedLeadJson = (await leadOkApprove.json()) as {
        data: {
          status: string;
          executionEnabled: boolean;
          executionStatus: string;
          approvalRequired: boolean;
          approvalHistory: { authorizationPolicy: string; executionTriggered: boolean }[];
        };
      };
      assert.equal(approvedLeadJson.data.status, 'APPROVED');
      assert.equal(approvedLeadJson.data.executionEnabled, false);
      assert.equal(approvedLeadJson.data.executionStatus, 'NOT_EXECUTED');
      assert.equal(approvedLeadJson.data.approvalRequired, true);
      assert.equal(
        approvedLeadJson.data.approvalHistory[0].authorizationPolicy,
        'verified_role_policy',
      );
      assert.equal(approvedLeadJson.data.approvalHistory[0].executionTriggered, false);

      // Verified CEO approves Adziink manager workflow
      const ceoApprove = await fetch(`${srv.baseUrl}/api/workflows/${mgrWfId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-ceo',
        },
        body: JSON.stringify({ divisionScope: 'adziink', comments: 'Approved by CEO' }),
      });
      assert.equal(ceoApprove.status, 200);

      // 10. Existing AI & safety invariants preserved under verified auth
      const aiStatusRes = await fetch(`${srv.baseUrl}/api/ai/provider/status`, {
        headers: { Authorization: 'Bearer tok-owner' },
      });
      assert.equal(aiStatusRes.status, 200);
      const aiStatusJson = (await aiStatusRes.json()) as {
        executionEnabled: boolean;
        toolsEnabled: boolean;
      };
      assert.equal(aiStatusJson.executionEnabled, false);
      assert.equal(aiStatusJson.toolsEnabled, false);

      const companyRepos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
      const wfRepo = new InMemoryDemoWorkflowRepository(
        createDemoWorkflowSeed(CANONICAL_ORGANIZATION_ID),
      );
      const orchestrator = new WorkflowOrchestrator({
        workflowRepository: wfRepo,
        companyRepositories: companyRepos,
      });
      assert.equal(orchestrator.listTemplates('all').length, 8);
      const beforeTasks = await companyRepos.tasks.list({
        organizationId: CANONICAL_ORGANIZATION_ID,
        authorizedDivisions: ['adziink', 'tamkin_express'],
        divisionScope: 'all',
      });
      assert.ok(beforeTasks.length > 0);
      assert.equal(BACKEND_ROLE_PERMISSIONS.ceo.has('approval:decide'), true);
      assert.throws(() =>
        assertPermission(
          {
            authenticated: false,
            authMode: 'unauthenticated',
            actorId: 'anon',
            role: 'owner',
            organizationId: CANONICAL_ORGANIZATION_ID,
            allowedDivisions: ['adziink', 'tamkin_express'],
            accountStatus: 'active',
          },
          'workspace:read',
        ),
      );
    } finally {
      await srv.close();
    }
  });
});
