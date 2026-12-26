import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import {
  buildConsolidatedRevenueBreakdown,
  CANONICAL_ORGANIZATION_ID,
  filterByOrganizationAndDivision,
  INITIAL_REVENUE_STREAM_TARGETS,
  normalizeDivisionScope,
} from '../shared/domain/isolation';
import {
  GoalHorizonEnum,
  GoalStatusEnum,
  TaskPriorityEnum,
  TaskStatusEnum,
  type BaseEntity,
  type Task,
} from '../shared/domain/models';
import {
  addFils,
  aedToFils,
  divideFilsRounded,
  filsToAed,
  ratioBasisPoints,
  subtractFils,
} from '../shared/domain/money';
import { createInMemoryDemoRepositories } from '../shared/demo/inMemoryRepositories';
import { createDemoDatasetSnapshot } from '../shared/demo/seedDataset';
import { createApiApp } from '../server/src/app';
import { createTestTokenVerifier, TEST_OWNER_HEADERS } from './testAuthHelper';

function assertHasBaseFields(record: BaseEntity<string>, label: string): void {
  assert.equal(typeof record.id, 'string', `${label}: id must be string`);
  assert.ok(record.id.length > 0, `${label}: id must be non-empty`);
  assert.equal(typeof record.organizationId, 'string', `${label}: organizationId must be string`);
  assert.equal(typeof record.divisionId, 'string', `${label}: divisionId must be string`);
  assert.equal(typeof record.createdAt, 'string', `${label}: createdAt must be string`);
  assert.equal(typeof record.updatedAt, 'string', `${label}: updatedAt must be string`);
  assert.equal(typeof record.createdBy, 'string', `${label}: createdBy must be string`);
  assert.equal(typeof record.status, 'string', `${label}: status must be string`);
}

describe('Phase 3 Domain Models & Seed Integrity', () => {
  it('populates all 17 domain entities with required base fields and zero missing metadata', () => {
    const snapshot = createDemoDatasetSnapshot();
    const collections: readonly [string, readonly BaseEntity<string>[]][] = [
      ['organizations', snapshot.organizations],
      ['divisions', snapshot.divisions],
      ['departments', snapshot.departments],
      ['users', snapshot.users],
      ['employees', snapshot.employees],
      ['agents', snapshot.agents],
      ['goals', snapshot.goals],
      ['initiatives', snapshot.initiatives],
      ['tasks', snapshot.tasks],
      ['clients', snapshot.clients],
      ['leads', snapshot.leads],
      ['deals', snapshot.deals],
      ['projects', snapshot.projects],
      ['approvals', snapshot.approvals],
      ['decisions', snapshot.decisions],
      ['auditEvents', snapshot.auditEvents],
      ['kpis', snapshot.kpis],
    ];

    for (const [name, list] of collections) {
      assert.ok(list.length > 0, `${name} should contain at least 1 demo seed record`);
      for (const item of list) {
        assertHasBaseFields(item, name);
        assert.equal(item.dataOrigin, 'demo_seed', `${name} seed item must be labeled demo_seed`);
      }
    }

    assert.equal(snapshot.organizations[0].name, 'Adziink Group');
    const divNames = snapshot.divisions.map((d) => d.name).sort();
    assert.deepEqual(divNames, ['Adziink', 'Tamkin Express']);
  });
});

describe('Phase 3 Integer-Fils Financial Math & Consolidated Revenue', () => {
  it('avoids IEEE-754 floating-point drift using exact integer fils', () => {
    const a = aedToFils(0.1);
    const b = aedToFils(0.2);
    const sum = addFils(a, b);
    assert.equal(sum, 30);
    assert.equal(filsToAed(sum), 0.3);

    const diff = subtractFils(aedToFils(1_000_000), aedToFils(420_000));
    assert.equal(diff, 58_000_000);
    assert.equal(filsToAed(diff), 580_000);

    const monthly = divideFilsRounded(aedToFils(1_000_000), 12);
    assert.equal(monthly, 8_333_333);
    assert.equal(ratioBasisPoints(aedToFils(420_000), aedToFils(1_000_000)), 4200);
  });

  it('validates initial planning targets sum strictly to AED 1,000,000', () => {
    const totalFils = addFils(
      ...INITIAL_REVENUE_STREAM_TARGETS.map((s) => s.annualPlanningTargetFils),
    );
    assert.equal(filsToAed(totalFils), 1_000_000);
    const byStream = Object.fromEntries(
      INITIAL_REVENUE_STREAM_TARGETS.map((s) => [s.stream, filsToAed(s.annualPlanningTargetFils)]),
    );
    assert.equal(byStream.business_setup, 420_000);
    assert.equal(byStream.marketing, 360_000);
    assert.equal(byStream.technology, 220_000);
  });

  it('consolidates booked, invoiced, collected, and recognized without losing division attribution', () => {
    const snapshot = createDemoDatasetSnapshot();
    const allSummary = buildConsolidatedRevenueBreakdown({
      organizationId: CANONICAL_ORGANIZATION_ID,
      divisions: snapshot.divisions,
      deals: snapshot.deals,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      requestedScope: 'all',
    });

    assert.equal(allSummary.isPlanningTargetData, true);
    assert.equal(allSummary.byDivision.length, 2);
    const divBookedSum = addFils(...allSummary.byDivision.map((d) => d.bookedFils));
    const divInvoicedSum = addFils(...allSummary.byDivision.map((d) => d.invoicedFils));
    const divCollectedSum = addFils(...allSummary.byDivision.map((d) => d.collectedFils));
    const divRecognizedSum = addFils(...allSummary.byDivision.map((d) => d.recognizedFils));

    assert.equal(divBookedSum, allSummary.totals.bookedFils);
    assert.equal(divInvoicedSum, allSummary.totals.invoicedFils);
    assert.equal(divCollectedSum, allSummary.totals.collectedFils);
    assert.equal(divRecognizedSum, allSummary.totals.recognizedFils);

    // Distinct revenue stages in seed data (booked >= invoiced >= collected >= recognized)
    assert.ok(allSummary.totals.bookedFils > allSummary.totals.invoicedFils);
    assert.ok(allSummary.totals.invoicedFils > allSummary.totals.collectedFils);
    assert.ok(allSummary.totals.collectedFils > allSummary.totals.recognizedFils);

    const adziinkOnly = buildConsolidatedRevenueBreakdown({
      organizationId: CANONICAL_ORGANIZATION_ID,
      divisions: snapshot.divisions,
      deals: snapshot.deals,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      requestedScope: 'adziink',
    });
    assert.equal(adziinkOnly.byDivision.length, 1);
    assert.equal(adziinkOnly.byDivision[0].divisionId, 'adziink');
    assert.equal(filsToAed(adziinkOnly.annualTargetFils), 580_000);

    const tamkinOnly = buildConsolidatedRevenueBreakdown({
      organizationId: CANONICAL_ORGANIZATION_ID,
      divisions: snapshot.divisions,
      deals: snapshot.deals,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      requestedScope: 'tamkin_express',
    });
    assert.equal(tamkinOnly.byDivision.length, 1);
    assert.equal(tamkinOnly.byDivision[0].divisionId, 'tamkin_express');
    assert.equal(filsToAed(tamkinOnly.annualTargetFils), 420_000);
  });
});

describe('Phase 3 Organization & Division Data Isolation', () => {
  it('strictly isolates records by organizationId and authorizedDivisions', () => {
    const records = [
      { id: '1', organizationId: CANONICAL_ORGANIZATION_ID, divisionId: 'adziink' as const },
      { id: '2', organizationId: CANONICAL_ORGANIZATION_ID, divisionId: 'tamkin_express' as const },
      { id: '3', organizationId: 'org-other-tenant', divisionId: 'adziink' as const },
      { id: '4', organizationId: CANONICAL_ORGANIZATION_ID, divisionId: 'shared' as const },
    ];

    const adzStrict = filterByOrganizationAndDivision(records, {
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      requestedScope: 'adziink',
      includeSharedInSingleDivision: false,
    });
    assert.deepEqual(adzStrict.map((r) => r.id), ['1']);

    // Client asking for tamkin_express when caller is only authorized for adziink
    const denied = filterByOrganizationAndDivision(records, {
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink'],
      requestedScope: 'tamkin_express',
    });
    assert.deepEqual(denied, []);

    // All scope for user restricted to tamkin_express never leaks adziink or foreign org
    const restrictedAll = filterByOrganizationAndDivision(records, {
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['tamkin_express'],
      requestedScope: 'all',
    });
    assert.deepEqual(restrictedAll.map((r) => r.id), ['2', '4']);
  });

  it('normalizes legacy tamkin alias cleanly and rejects invalid scopes', () => {
    assert.equal(normalizeDivisionScope('all'), 'all');
    assert.equal(normalizeDivisionScope('adziink'), 'adziink');
    assert.equal(normalizeDivisionScope('tamkin_express'), 'tamkin_express');
    assert.equal(normalizeDivisionScope('tamkin'), 'tamkin_express');
    assert.equal(normalizeDivisionScope('unknown_div'), null);
  });
});

describe('Phase 3 Demo Repository Task & Goal CRUD', () => {
  it('creates and updates demo tasks and goals safely with demo_runtime label', async () => {
    const snapshot = createDemoDatasetSnapshot();
    const foreignTask: Task = {
      ...snapshot.tasks[0],
      id: 'TSK-FOREIGN',
      organizationId: 'org-other-tenant',
    };
    snapshot.tasks.push(foreignTask);
    const repos = createInMemoryDemoRepositories(snapshot);

    const ctx = {
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'] as const,
      divisionScope: 'all' as const,
    };

    const listed = await repos.tasks.list(ctx);
    assert.ok(!listed.some((t) => t.id === 'TSK-FOREIGN'), 'Foreign org task must never leak');

    const createdTask = await repos.tasks.createDemo(
      {
        title: 'Verify Q4 retainer renewals',
        divisionId: 'adziink',
        departmentKey: 'sales',
        assigneeName: 'Rami Haddad',
        priority: TaskPriorityEnum.High,
        deadline: '2026-10-25',
      },
      ctx,
      'test-actor',
    );
    assert.equal(createdTask.dataOrigin, 'demo_runtime');
    assert.equal(createdTask.organizationId, CANONICAL_ORGANIZATION_ID);
    assert.equal(createdTask.status, TaskStatusEnum.Backlog);

    const updatedTask = await repos.tasks.updateDemo(
      createdTask.id,
      { status: TaskStatusEnum.InProgress },
      ctx,
    );
    assert.equal(updatedTask?.status, TaskStatusEnum.InProgress);

    // Updating a foreign-tenant task must return null
    const crossOrgUpdate = await repos.tasks.updateDemo(
      'TSK-FOREIGN',
      { status: TaskStatusEnum.Done },
      ctx,
    );
    assert.equal(crossOrgUpdate, null);

    const createdGoal = await repos.goals.createDemo(
      {
        title: 'Q4 Tamkin Express Expansion',
        divisionId: 'tamkin_express',
        horizon: GoalHorizonEnum.Quarterly,
        departmentKey: 'operations',
        unit: 'AED',
        targetValueAed: 120_000,
        currentValueAed: 30_000,
        dueDate: '2026-12-31',
        ownerName: 'Salma Rahman',
      },
      ctx,
      'test-actor',
    );
    assert.equal(createdGoal.targetValueFils, 12_000_000);
    assert.equal(createdGoal.dataOrigin, 'demo_runtime');

    const updatedGoal = await repos.goals.updateDemo(
      createdGoal.id,
      { currentValueAed: 65_000, status: GoalStatusEnum.OnTrack },
      ctx,
    );
    assert.equal(updatedGoal?.currentValueFils, 6_500_000);
  });
});

describe('Phase 3 REST API Integration & Error Handling', () => {
  it('serves all 12 GET endpoints, revenue summary, demo writes, and standardized errors', async () => {
    const app = createApiApp({ tokenVerifier: createTestTokenVerifier() });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const endpoints = [
        '/api/organizations',
        '/api/divisions',
        '/api/departments',
        '/api/agents',
        '/api/goals',
        '/api/tasks',
        '/api/clients',
        '/api/leads',
        '/api/deals',
        '/api/approvals',
        '/api/decisions',
        '/api/kpis',
      ];

      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep}`, { headers: TEST_OWNER_HEADERS });
        assert.equal(res.status, 200, `${ep} should return 200`);
        const json = (await res.json()) as {
          mode: string;
          persistent: boolean;
          count: number;
          data: unknown[];
        };
        assert.equal(json.mode, 'DEMO_MODE');
        assert.equal(json.persistent, false);
        assert.equal(json.count, json.data.length);
        assert.ok(json.data.length > 0, `${ep} should return demo records`);
      }

      // Division filtering on /api/deals
      const adzDealsRes = await fetch(`${baseUrl}/api/deals?divisionId=adziink`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(adzDealsRes.status, 200);
      const adzDeals = (await adzDealsRes.json()) as { data: { divisionId: string }[] };
      assert.ok(adzDeals.data.length > 0);
      assert.ok(adzDeals.data.every((d) => d.divisionId === 'adziink'));

      // Revenue summary
      const revRes = await fetch(`${baseUrl}/api/revenue/summary?divisionId=all`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(revRes.status, 200);
      const revJson = (await revRes.json()) as {
        mode: string;
        persistent: boolean;
        data: { annualTargetFils: number; byDivision: unknown[] };
      };
      assert.equal(revJson.mode, 'DEMO_MODE');
      assert.equal(revJson.persistent, false);
      assert.equal(revJson.data.annualTargetFils, 100_000_000);
      assert.equal(revJson.data.byDivision.length, 2);

      // DEMO MODE task creation + update
      const createTaskRes = await fetch(`${baseUrl}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          title: 'API test demo task',
          divisionId: 'tamkin_express',
          departmentKey: 'operations',
          assigneeName: 'Salma Rahman',
          priority: 'high',
          deadline: '2026-11-01',
        }),
      });
      assert.equal(createTaskRes.status, 201);
      const createdTaskJson = (await createTaskRes.json()) as {
        mode: string;
        persistent: boolean;
        data: { id: string; dataOrigin: string };
      };
      assert.equal(createdTaskJson.mode, 'DEMO_MODE');
      assert.equal(createdTaskJson.persistent, false);
      assert.equal(createdTaskJson.data.dataOrigin, 'demo_runtime');

      const patchTaskRes = await fetch(`${baseUrl}/api/tasks/${createdTaskJson.data.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({ status: 'in_progress' }),
      });
      assert.equal(patchTaskRes.status, 200);
      const patchedTaskJson = (await patchTaskRes.json()) as { data: { status: string } };
      assert.equal(patchedTaskJson.data.status, 'in_progress');

      // DEMO MODE goal creation + update
      const createGoalRes = await fetch(`${baseUrl}/api/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          title: 'API test quarterly goal',
          divisionId: 'adziink',
          horizon: 'quarterly',
          departmentKey: 'marketing',
          unit: 'AED',
          targetValueAed: 90000,
          currentValueAed: 15000,
          dueDate: '2026-12-31',
          ownerName: 'Nadia Khoury',
        }),
      });
      assert.equal(createGoalRes.status, 201);
      const createdGoalJson = (await createGoalRes.json()) as {
        mode: string;
        persistent: boolean;
        data: { id: string; targetValueFils: number };
      };
      assert.equal(createdGoalJson.mode, 'DEMO_MODE');
      assert.equal(createdGoalJson.persistent, false);
      assert.equal(createdGoalJson.data.targetValueFils, 9_000_000);

      const patchGoalRes = await fetch(`${baseUrl}/api/goals/${createdGoalJson.data.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({ currentValueAed: 45000, status: 'on_track' }),
      });
      assert.equal(patchGoalRes.status, 200);

      // Cross-organization request must return 403
      const crossOrgRes = await fetch(`${baseUrl}/api/tasks?organizationId=org-evil-tenant`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(crossOrgRes.status, 403);
      const crossOrgJson = (await crossOrgRes.json()) as { error: { code: string; requestId: string } };
      assert.equal(crossOrgJson.error.code, 'FORBIDDEN');
      assert.ok(crossOrgJson.error.requestId.startsWith('req_'));

      // Invalid divisionId returns 400
      const invalidDivRes = await fetch(`${baseUrl}/api/clients?divisionId=invalid_brand`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(invalidDivRes.status, 400);

      // Missing task ID returns 404
      const missingRes = await fetch(`${baseUrl}/api/tasks/TSK-DOES-NOT-EXIST`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({ status: 'done' }),
      });
      assert.equal(missingRes.status, 404);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});
