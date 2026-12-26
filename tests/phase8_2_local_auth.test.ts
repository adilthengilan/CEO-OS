import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import {
  assertSafeLocalAuthEnvironment,
  isVerifiedLocalHost,
  loadBackendConfig,
} from '../server/src/config/env';
import {
  LOCAL_DEV_AUTH_MODE,
  LOCAL_DEV_ORGANIZATION_ID,
  LocalDevAuthService,
} from '../server/src/core/auth/localDevAuth';
import { BACKEND_ROLE_PERMISSIONS } from '../server/src/core/permissions/rbacPolicy';
import { ForbiddenError, UnauthorizedError } from '../server/src/utils/errors';

// Ensure repositories & default config initialize cleanly for local dev tests.
const SAVED_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  LOCAL_AUTH_ENABLED: process.env.LOCAL_AUTH_ENABLED,
  ORGANIZATION_ID: process.env.ORGANIZATION_ID,
};

process.env.NODE_ENV = 'development';
process.env.LOCAL_AUTH_ENABLED = 'true';
process.env.ORGANIZATION_ID = LOCAL_DEV_ORGANIZATION_ID;

const { createApiApp } = await import('../server/src/app');

async function startLocalAuthTestServer(localAuthService = new LocalDevAuthService()) {
  const app = createApiApp({ localAuthService });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    localAuthService,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function withEnvOverrides(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<void>,
) {
  const previous = new Map<string, string | undefined>();
  for (const [key, val] of Object.entries(overrides)) {
    previous.set(key, process.env[key]);
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
  try {
    await fn();
  } finally {
    for (const [key, val] of previous.entries()) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

describe('Phase 8.2 — Environment Startup Guards & Default Fail-Closed Posture', () => {
  it('1. keeps local authentication disabled by default when LOCAL_AUTH_ENABLED is unset or false', () => {
    const unsetCfg = loadBackendConfig({ NODE_ENV: 'development' });
    assert.equal(unsetCfg.localAuthEnabled, false);

    const falseCfg = loadBackendConfig({
      NODE_ENV: 'development',
      LOCAL_AUTH_ENABLED: 'false',
    });
    assert.equal(falseCfg.localAuthEnabled, false);

    const prodCfg = loadBackendConfig({ NODE_ENV: 'production' });
    assert.equal(prodCfg.localAuthEnabled, false);
  });

  it('2. rejects startup immediately if LOCAL_AUTH_ENABLED=true outside verified local development', () => {
    for (const badNodeEnv of [undefined, '', 'production', 'staging', 'test']) {
      assert.throws(
        () =>
          assertSafeLocalAuthEnvironment({
            NODE_ENV: badNodeEnv,
            LOCAL_AUTH_ENABLED: 'true',
          }),
        /requires NODE_ENV=development/,
      );
    }

    // Staging/production env override markers rejected
    for (const key of ['APP_ENV', 'DEPLOYMENT_ENV', 'ENVIRONMENT'] as const) {
      assert.throws(
        () =>
          assertSafeLocalAuthEnvironment({
            NODE_ENV: 'development',
            LOCAL_AUTH_ENABLED: 'true',
            [key]: 'staging',
          }),
        /forbidden/,
      );
    }

    // Hosted/shared deploy markers rejected
    for (const marker of [
      'VERCEL_ENV',
      'RAILWAY_ENVIRONMENT',
      'FLY_APP_NAME',
      'HEROKU_APP_NAME',
      'RENDER',
      'CLOUD_RUN_JOB',
      'KUBERNETES_SERVICE_HOST',
      'ECS_CONTAINER_METADATA_URI',
    ]) {
      assert.throws(
        () =>
          assertSafeLocalAuthEnvironment({
            NODE_ENV: 'development',
            LOCAL_AUTH_ENABLED: 'true',
            [marker]: '1',
          }),
        /hosted\/shared deployment/,
      );
    }

    // Shared preview URL & non-local hosts rejected
    assert.throws(
      () =>
        assertSafeLocalAuthEnvironment({
          NODE_ENV: 'development',
          LOCAL_AUTH_ENABLED: 'true',
          APP_URL: 'https://ais-pre-shared123.europe-west3.run.app',
        }),
      /shared preview/,
    );

    assert.throws(
      () =>
        assertSafeLocalAuthEnvironment({
          NODE_ENV: 'development',
          LOCAL_AUTH_ENABLED: 'true',
          APP_URL: 'https://ceo-os.example.com',
        }),
      /non-local host/,
    );

    assert.throws(
      () =>
        assertSafeLocalAuthEnvironment({
          NODE_ENV: 'development',
          LOCAL_AUTH_ENABLED: 'true',
          K_SERVICE: 'ceo-os-prod',
        }),
      /Cloud Run/,
    );

    // Valid local loopback and verified AI Studio private dev host succeed
    const loopbackResult = assertSafeLocalAuthEnvironment({
      NODE_ENV: 'development',
      LOCAL_AUTH_ENABLED: 'true',
      APP_URL: 'http://localhost:3000',
    });
    assert.equal(loopbackResult.localAuthEnabled, true);
    assert.equal(isVerifiedLocalHost('localhost', loopbackResult.localDevAllowedHosts), true);
    assert.equal(isVerifiedLocalHost('127.0.0.1', loopbackResult.localDevAllowedHosts), true);
    assert.equal(
      isVerifiedLocalHost('ais-pre-shared.europe-west3.run.app', loopbackResult.localDevAllowedHosts),
      false,
    );
  });
});

describe('Phase 8.2 — All 6 RBAC Roles, Isolation, Spoof Rejection & Production Fail-Closed', () => {
  it('3–10. verifies local dev auth end-to-end across all security scenarios', async () => {
    const srv = await startLocalAuthTestServer();
    try {
      // Confirm health shows Firebase Auth & Firestore remain disconnected while LOCAL_DEVELOPMENT_AUTH is active
      const healthRes = await fetch(`${srv.baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as {
        capabilities: {
          authProviderConfigured: boolean;
          firestoreConfigured: boolean;
          localDevAuthEnabled: boolean;
          authModeLabel: string;
        };
      };
      assert.equal(healthJson.capabilities.authProviderConfigured, false);
      assert.equal(healthJson.capabilities.firestoreConfigured, false);
      assert.equal(healthJson.capabilities.localDevAuthEnabled, true);
      assert.equal(healthJson.capabilities.authModeLabel, LOCAL_DEV_AUTH_MODE);

      // 3. All 6 RBAC roles can sign in with server-generated identities and permissions
      const profilesRes = await fetch(`${srv.baseUrl}/api/auth/local/profiles`);
      assert.equal(profilesRes.status, 200);
      const profilesJson = (await profilesRes.json()) as {
        authMode: string;
        organizationId: string;
        profiles: Array<{
          profileId: string;
          role: keyof typeof BACKEND_ROLE_PERMISSIONS;
          organizationId: string;
          allowedDivisions: string[];
          sessionLabel: string;
          permissions: string[];
        }>;
      };
      assert.equal(profilesJson.authMode, LOCAL_DEV_AUTH_MODE);
      assert.equal(profilesJson.organizationId, LOCAL_DEV_ORGANIZATION_ID);
      assert.equal(profilesJson.profiles.length, 6);

      const roleTokens = new Map<string, string>();
      for (const profile of profilesJson.profiles) {
        const loginRes = await fetch(`${srv.baseUrl}/api/auth/local/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profileId: profile.profileId }),
        });
        assert.equal(loginRes.status, 200);
        const sessionJson = (await loginRes.json()) as {
          authMode: string;
          token: string;
          user: {
            role: string;
            organizationId: string;
            allowedDivisions: string[];
            authMode: string;
            sessionLabel: string;
            permissions: string[];
          };
        };
        assert.equal(sessionJson.authMode, LOCAL_DEV_AUTH_MODE);
        assert.equal(sessionJson.user.authMode, LOCAL_DEV_AUTH_MODE);
        assert.equal(sessionJson.user.sessionLabel, LOCAL_DEV_AUTH_MODE);
        assert.equal(sessionJson.user.organizationId, LOCAL_DEV_ORGANIZATION_ID);
        assert.deepEqual(sessionJson.user.allowedDivisions, ['adziink', 'tamkin_express']);
        assert.deepEqual(
          new Set(sessionJson.user.permissions),
          BACKEND_ROLE_PERMISSIONS[profile.role],
        );

        // Confirm /api/auth/me reflects exact same verified claims & label
        const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${sessionJson.token}` },
        });
        assert.equal(meRes.status, 200);
        const meJson = (await meRes.json()) as {
          user: { authMode: string; sessionLabel: string; role: string; organizationId: string };
        };
        assert.equal(meJson.user.authMode, LOCAL_DEV_AUTH_MODE);
        assert.equal(meJson.user.sessionLabel, LOCAL_DEV_AUTH_MODE);
        assert.equal(meJson.user.role, profile.role);
        assert.equal(meJson.user.organizationId, LOCAL_DEV_ORGANIZATION_ID);

        roleTokens.set(profile.role, sessionJson.token);
      }

      const ownerToken = roleTokens.get('owner')!;
      const ceoToken = roleTokens.get('ceo')!;
      const deptLeadToken = roleTokens.get('department_lead')!;
      const managerToken = roleTokens.get('manager')!;
      const employeeToken = roleTokens.get('employee')!;
      const analystToken = roleTokens.get('analyst')!;

      // 4. RBAC matrix enforcement across all 6 roles
      // Analyst: read OK, task create 403, AI brief OK, workflow approve 403
      assert.equal(
        (await fetch(`${srv.baseUrl}/api/tasks`, {
          headers: { Authorization: `Bearer ${analystToken}` },
        })).status,
        200,
      );
      assert.equal(
        (
          await fetch(`${srv.baseUrl}/api/tasks`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${analystToken}`,
            },
            body: JSON.stringify({
              title: 'Analyst Blocked Task',
              divisionId: 'adziink',
              departmentKey: 'technology',
              assigneeName: 'Zaid',
              priority: 'medium',
              deadline: '2026-12-30',
            }),
          })
        ).status,
        403,
      );

      // Employee: task create OK (201), goal create 403, workflow create 403
      assert.equal(
        (
          await fetch(`${srv.baseUrl}/api/tasks`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${employeeToken}`,
            },
            body: JSON.stringify({
              title: 'Employee Local Task',
              divisionId: 'adziink',
              departmentKey: 'technology',
              assigneeName: 'Zaid',
              priority: 'medium',
              deadline: '2026-12-30',
            }),
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await fetch(`${srv.baseUrl}/api/goals`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${employeeToken}`,
            },
            body: JSON.stringify({
              title: 'Employee Blocked Goal',
              divisionId: 'adziink',
              horizon: 'quarterly',
              departmentKey: 'technology',
              unit: 'AED',
              targetValueAed: 25000,
              dueDate: '2026-12-30',
              ownerName: 'Zaid',
            }),
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${srv.baseUrl}/api/workflows`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${employeeToken}`,
            },
            body: JSON.stringify({
              title: 'Employee Blocked Workflow',
              divisionId: 'adziink',
              department: 'technology',
              priority: 'medium',
            }),
          })
        ).status,
        403,
      );

      // Manager: can create workflow draft & submit, cannot approve (403)
      const mgrCreateRes = await fetch(`${srv.baseUrl}/api/workflows`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${managerToken}`,
        },
        body: JSON.stringify({
          title: 'Local Dev Manager Draft',
          divisionId: 'adziink',
          department: 'technology',
          priority: 'medium',
        }),
      });
      assert.equal(mgrCreateRes.status, 201);
      const mgrWfId = ((await mgrCreateRes.json()) as { data: { workflowId: string } }).data
        .workflowId;

      assert.equal(
        (
          await fetch(`${srv.baseUrl}/api/workflows/${mgrWfId}/submit`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${managerToken}`,
            },
            body: JSON.stringify({ divisionScope: 'adziink' }),
          })
        ).status,
        200,
      );

      // 7. Employees, Managers, and Analysts receive 403 on workflow approval decisions
      for (const blockedToken of [employeeToken, managerToken, analystToken]) {
        for (const action of ['approve', 'reject', 'request-changes']) {
          const decisionRes = await fetch(`${srv.baseUrl}/api/workflows/${mgrWfId}/${action}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${blockedToken}`,
            },
            body: JSON.stringify({ divisionScope: 'adziink', comments: 'Attempt' }),
          });
          assert.equal(
            decisionRes.status,
            403,
            `Expected 403 for ${action} using non-approver role`,
          );
        }
      }

      // Department Lead / CEO / Owner can approve workflows (execution stays disabled!)
      const deptLeadApprove = await fetch(`${srv.baseUrl}/api/workflows/${mgrWfId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deptLeadToken}`,
        },
        body: JSON.stringify({ divisionScope: 'adziink', comments: 'Local dev lead approval' }),
      });
      assert.equal(deptLeadApprove.status, 200);
      const approvedJson = (await deptLeadApprove.json()) as {
        data: {
          status: string;
          executionEnabled: boolean;
          executionStatus: string;
          approvalRequired: boolean;
        };
      };
      // 10. Existing AI & workflow safety invariants preserved
      assert.equal(approvedJson.data.status, 'APPROVED');
      assert.equal(approvedJson.data.executionEnabled, false);
      assert.equal(approvedJson.data.executionStatus, 'NOT_EXECUTED');
      assert.equal(approvedJson.data.approvalRequired, true);

      // CEO & Owner have goal creation permission
      const ceoGoalRes = await fetch(`${srv.baseUrl}/api/goals`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ceoToken}`,
        },
        body: JSON.stringify({
          title: 'CEO Q4 Strategic Target',
          divisionId: 'tamkin_express',
          horizon: 'quarterly',
          departmentKey: 'operations',
          unit: 'AED',
          targetValueAed: 150000,
          dueDate: '2026-12-30',
          ownerName: 'Tariq',
        }),
      });
      assert.equal(ceoGoalRes.status, 201);

      // 5. Cross-organization access rejected with 403
      const crossOrgQuery = await fetch(
        `${srv.baseUrl}/api/tasks?organizationId=org_foreign_tenant`,
        { headers: { Authorization: `Bearer ${ownerToken}` } },
      );
      assert.equal(crossOrgQuery.status, 403);

      // 6. Unauthorized division isolation (division-restricted token check + invalid division)
      const invalidDivRes = await fetch(`${srv.baseUrl}/api/deals?divisionId=unknown_div`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      assert.equal(invalidDivRes.status, 400);

      // Verify single-division local verification rejects forbidden division when division claim is restricted
      assert.throws(() =>
        srv.localAuthService.verifySessionToken(
          ownerToken,
          loadBackendConfig({
            NODE_ENV: 'development',
            LOCAL_AUTH_ENABLED: 'true',
            ORGANIZATION_ID: 'org_other_tenant',
          }),
        ),
      (err: unknown) => err instanceof ForbiddenError);

      // 8. Client cannot assign itself owner role or spoof role/org headers
      for (const forbiddenField of [
        'role',
        'organizationId',
        'allowedDivisions',
        'permissions',
        'uid',
        'accountStatus',
        'authMode',
      ]) {
        const spoofBodyRes = await fetch(`${srv.baseUrl}/api/auth/local/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profileId: 'local-dev-analyst',
            [forbiddenField]: 'owner',
          }),
        });
        assert.equal(
          spoofBodyRes.status,
          403,
          `Expected 403 when client submits "${forbiddenField}"`,
        );
      }

      for (const spoofHeader of [
        'x-demo-workflow-role',
        'x-user-role',
        'x-role-override',
        'x-auth-role',
        'x-organization-id',
        'x-allowed-divisions',
      ]) {
        const hdrRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
          headers: {
            Authorization: `Bearer ${analystToken}`,
            [spoofHeader]: 'owner',
          },
        });
        assert.equal(hdrRes.status, 403, `Expected 403 for spoof header ${spoofHeader}`);
      }

      // Tampering with local dev token signature fails closed with 401
      const tampered = `${analystToken.slice(0, -4)}AAAA`;
      assert.equal(
        (
          await fetch(`${srv.baseUrl}/api/auth/me`, {
            headers: { Authorization: `Bearer ${tampered}` },
          })
        ).status,
        401,
      );

      // Non-local Host or X-Forwarded-Host header fails closed on local auth routes and tokens
      // (Uses node:http because Fetch forbids setting a custom Host header.)
      const sendRawHttp = (
        method: string,
        path: string,
        headers: Record<string, string>,
        body?: unknown,
      ) =>
        new Promise<{ status: number }>((resolve, reject) => {
          const url = new URL(srv.baseUrl);
          const payload = body !== undefined ? JSON.stringify(body) : undefined;
          const req = http.request(
            {
              hostname: url.hostname,
              port: Number(url.port),
              path,
              method,
              headers: {
                ...headers,
                ...(payload
                  ? {
                      'Content-Type': 'application/json',
                      'Content-Length': Buffer.byteLength(payload),
                    }
                  : {}),
              },
            },
            (res) => {
              res.resume();
              res.on('end', () => resolve({ status: res.statusCode ?? 0 }));
            },
          );
          req.on('error', reject);
          if (payload) req.write(payload);
          req.end();
        });

      const nonLocalSession = await sendRawHttp(
        'POST',
        '/api/auth/local/session',
        { Host: 'ais-pre-shared.europe-west3.run.app' },
        { profileId: 'local-dev-owner' },
      );
      assert.equal(nonLocalSession.status, 403);

      const nonLocalApi = await sendRawHttp('GET', '/api/auth/me', {
        Authorization: `Bearer ${ownerToken}`,
        Host: 'ais-pre-shared.europe-west3.run.app',
      });
      assert.equal(nonLocalApi.status, 403);

      const spoofedForwardedHostApi = await sendRawHttp('GET', '/api/auth/me', {
        Authorization: `Bearer ${ownerToken}`,
        Host: 'prod.example.com',
        'X-Forwarded-Host': 'localhost',
      });
      assert.equal(spoofedForwardedHostApi.status, 403);

      const nonLocalForwardedHostApi = await sendRawHttp('GET', '/api/auth/me', {
        Authorization: `Bearer ${ownerToken}`,
        'X-Forwarded-Host': 'ais-pre-shared.europe-west3.run.app',
      });
      assert.equal(nonLocalForwardedHostApi.status, 403);

      // Logout revokes token immediately
      const logoutRes = await fetch(`${srv.baseUrl}/api/auth/local/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${employeeToken}` },
      });
      assert.equal(logoutRes.status, 200);
      assert.equal(
        (
          await fetch(`${srv.baseUrl}/api/auth/me`, {
            headers: { Authorization: `Bearer ${employeeToken}` },
          })
        ).status,
        401,
      );

      // 1 & 9. Disabling LOCAL_AUTH_ENABLED or running NODE_ENV=production fails closed immediately
      await withEnvOverrides(
        { NODE_ENV: 'production', LOCAL_AUTH_ENABLED: undefined },
        async () => {
          const prodHealth = await (await fetch(`${srv.baseUrl}/api/health`)).json() as {
            capabilities: { localDevAuthEnabled: boolean; authModeLabel: string };
          };
          assert.equal(prodHealth.capabilities.localDevAuthEnabled, false);
          assert.equal(prodHealth.capabilities.authModeLabel, 'UNCONFIGURED');

          // Local auth endpoints return 404
          assert.equal((await fetch(`${srv.baseUrl}/api/auth/local/profiles`)).status, 404);
          assert.equal(
            (
              await fetch(`${srv.baseUrl}/api/auth/local/session`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ profileId: 'local-dev-owner' }),
              })
            ).status,
            404,
          );

          // Local dev token cannot authenticate in production (401 fail closed)
          assert.equal(
            (
              await fetch(`${srv.baseUrl}/api/tasks`, {
                headers: { Authorization: `Bearer ${ownerToken}` },
              })
            ).status,
            401,
          );

          // Protected route without token fails closed (401)
          assert.equal((await fetch(`${srv.baseUrl}/api/tasks`)).status, 401);

          // Direct call to service fails closed
          assert.throws(
            () =>
              srv.localAuthService.verifySessionToken(
                ownerToken,
                loadBackendConfig({ NODE_ENV: 'production' }),
              ),
            (err: unknown) => err instanceof UnauthorizedError,
          );
        },
      );

      // AI status flags remain safe under local dev auth
      const aiRes = await fetch(`${srv.baseUrl}/api/ai/provider/status`, {
        headers: { Authorization: `Bearer ${ceoToken}` },
      });
      assert.equal(aiRes.status, 200);
      const aiJson = (await aiRes.json()) as {
        executionEnabled: boolean;
        toolsEnabled: boolean;
      };
      assert.equal(aiJson.executionEnabled, false);
      assert.equal(aiJson.toolsEnabled, false);
    } finally {
      await srv.close();
      if (SAVED_ENV.NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = SAVED_ENV.NODE_ENV;
      if (SAVED_ENV.LOCAL_AUTH_ENABLED === undefined) delete process.env.LOCAL_AUTH_ENABLED;
      else process.env.LOCAL_AUTH_ENABLED = SAVED_ENV.LOCAL_AUTH_ENABLED;
      if (SAVED_ENV.ORGANIZATION_ID === undefined) delete process.env.ORGANIZATION_ID;
      else process.env.ORGANIZATION_ID = SAVED_ENV.ORGANIZATION_ID;
    }
  });
});
