import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createInMemoryDemoRepositories } from '../shared/demo/inMemoryRepositories';
import { createDemoDatasetSnapshot } from '../shared/demo/seedDataset';
import { CANONICAL_ORGANIZATION_ID } from '../shared/domain/isolation';
import { createApiApp } from '../server/src/app';
import { validateAndAnalyzeDependencies } from '../server/src/core/workflows/engine/TaskDependencyEngine';
import { buildManualWorkflowDraft, buildWorkflowFromTemplate } from '../server/src/core/workflows/engine/WorkflowPlanner';
import { calculateWorkflowProgress } from '../server/src/core/workflows/engine/WorkflowProgressCalculator';
import {
  assertSafeInitialWorkflowState,
  assertValidWorkflowTransition,
} from '../server/src/core/workflows/engine/WorkflowStateMachine';
import { WorkflowOrchestrator } from '../server/src/core/workflows/orchestration/WorkflowOrchestrator';
import {
  assertCanReviewWorkflow,
  assertWorkflowSafetyInvariants,
  WORKFLOW_EXECUTION_POLICY,
} from '../server/src/core/workflows/policies/WorkflowExecutionPolicy';
import { workflowTemplateRegistry } from '../server/src/core/workflows/registry/WorkflowTemplateRegistry';
import {
  createDemoWorkflowSeed,
  InMemoryDemoWorkflowRepository,
} from '../server/src/core/workflows/repositories/WorkflowRepository';
import {
  WorkflowApprovalStatus,
  WorkflowSourceType,
  WorkflowState,
  type WorkflowRecord,
} from '../server/src/core/workflows/types/workflow';
import type { WorkflowTaskDraft } from '../server/src/core/workflows/types/workflowTask';
import { validateWorkflowRecord } from '../server/src/core/workflows/validation/WorkflowValidator';
import {
  createTestTokenVerifier,
  TEST_OWNER_AUTH_CONTEXT,
  TEST_OWNER_CLAIMS,
  TEST_OWNER_HEADERS,
  TEST_OWNER_TOKEN,
} from './testAuthHelper';

describe('Phase 6 Safety Policy, Templates & State Machine', () => {
  it('enforces immutable execution safety policy and provides all 8 DEMO templates', () => {
    assert.equal(WORKFLOW_EXECUTION_POLICY.executionEnabled, false);
    assert.equal(WORKFLOW_EXECUTION_POLICY.mode, 'DEMO_WORKFLOW');
    assert.equal(WORKFLOW_EXECUTION_POLICY.executionStatus, 'NOT_EXECUTED');
    assert.equal(WORKFLOW_EXECUTION_POLICY.approvalRequired, true);
    assert.ok(WORKFLOW_EXECUTION_POLICY.forbiddenActions.length >= 6);

    assert.throws(() =>
      assertWorkflowSafetyInvariants({
        executionEnabled: true,
        mode: 'DEMO_WORKFLOW',
        executionStatus: 'NOT_EXECUTED',
        approvalRequired: true,
      }),
    );

    const templates = workflowTemplateRegistry.list();
    assert.equal(templates.length, 8);
    for (const tpl of templates) {
      assert.equal(tpl.isDemoTemplate, true);
      const wf = buildWorkflowFromTemplate({
        template: tpl,
        organizationId: CANONICAL_ORGANIZATION_ID,
        createdBy: 'test-runner',
      });
      assert.equal(wf.status, WorkflowState.Draft);
      assert.equal(wf.executionEnabled, false);
      assert.equal(wf.executionStatus, 'NOT_EXECUTED');
      validateWorkflowRecord(wf);
    }
  });

  it('validates allowed transitions and rejects invalid transitions and unsafe initial states', () => {
    assert.doesNotThrow(() => assertSafeInitialWorkflowState(WorkflowState.Draft));
    assert.throws(() => assertSafeInitialWorkflowState(WorkflowState.InProgress));
    assert.throws(() => assertSafeInitialWorkflowState(WorkflowState.Completed));

    // Valid transitions
    assert.doesNotThrow(() =>
      assertValidWorkflowTransition(WorkflowState.Draft, WorkflowState.PendingApproval),
    );
    assert.doesNotThrow(() =>
      assertValidWorkflowTransition(WorkflowState.PendingApproval, WorkflowState.Approved),
    );
    assert.doesNotThrow(() =>
      assertValidWorkflowTransition(WorkflowState.PendingApproval, WorkflowState.Rejected),
    );
    assert.doesNotThrow(() =>
      assertValidWorkflowTransition(WorkflowState.Approved, WorkflowState.InProgress),
    );
    assert.doesNotThrow(() =>
      assertValidWorkflowTransition(WorkflowState.InProgress, WorkflowState.Blocked),
    );
    assert.doesNotThrow(() =>
      assertValidWorkflowTransition(WorkflowState.Blocked, WorkflowState.InProgress),
    );

    // Invalid transitions
    assert.throws(
      () => assertValidWorkflowTransition(WorkflowState.Draft, WorkflowState.Approved),
      /Invalid workflow state transition/,
    );
    assert.throws(
      () => assertValidWorkflowTransition(WorkflowState.Draft, WorkflowState.Completed),
      /Invalid workflow state transition/,
    );
    assert.throws(
      () => assertValidWorkflowTransition(WorkflowState.Completed, WorkflowState.InProgress),
      /Invalid workflow state transition/,
    );
    assert.throws(
      () => assertValidWorkflowTransition(WorkflowState.Cancelled, WorkflowState.Approved),
      /Invalid workflow state transition/,
    );
  });
});

describe('Phase 6 Task Dependencies, Validation & Progress Math', () => {
  it('validates task dependencies, rejects missing refs and circular cycles', () => {
    const baseTask = (id: string, deps: string[]): WorkflowTaskDraft => ({
      taskId: id,
      workflowId: 'wf-cycle',
      title: `Task ${id}`,
      description: '',
      departmentId: 'operations',
      proposedAssigneeId: 'role-ops-manager',
      proposedAssigneeLabel: 'Ops Manager (Proposed)',
      priority: 'medium',
      status: 'draft',
      estimatedEffort: '2h',
      proposedDueDate: '2026-12-30',
      dependencies: deps,
      approvalStatus: 'pending_review',
    });

    // Valid DAG
    const dag = validateAndAnalyzeDependencies('wf-cycle', [
      baseTask('a', []),
      baseTask('b', ['a']),
      baseTask('c', ['b']),
    ]);
    assert.deepEqual(dag.topologicalOrder, ['a', 'b', 'c']);
    assert.equal(dag.edgeCount, 2);

    // Self-dependency rejected
    assert.throws(
      () => validateAndAnalyzeDependencies('wf-cycle', [baseTask('a', ['a'])]),
      /Circular dependency/,
    );

    // Multi-node cycle rejected (a -> b -> c -> a)
    assert.throws(
      () =>
        validateAndAnalyzeDependencies('wf-cycle', [
          baseTask('a', ['c']),
          baseTask('b', ['a']),
          baseTask('c', ['b']),
        ]),
      /Circular dependency/,
    );

    // Missing reference rejected
    assert.throws(
      () => validateAndAnalyzeDependencies('wf-cycle', [baseTask('a', ['missing'])]),
      /unknown taskId/,
    );
  });

  it('calculates progress accurately including overdue planned milestones', () => {
    const wf = buildManualWorkflowDraft(
      {
        organizationId: CANONICAL_ORGANIZATION_ID,
        divisionId: 'adziink',
        title: 'Progress Check Workflow',
        description: 'Demo math test',
        objective: 'Check progress calculator',
        priority: 'high',
        department: 'technology',
        proposedStartDate: '2026-12-01',
        proposedDueDate: '2026-12-11',
        createdBy: 'test',
        tasks: [
          { taskId: 't1', title: 'Spec', departmentId: 'technology', proposedDueDate: '2026-12-05' },
          { taskId: 't2', title: 'Build', departmentId: 'technology', proposedDueDate: '2026-12-11' },
        ],
      },
      new Date('2026-12-01T00:00:00Z'),
    );

    const updated: WorkflowRecord = {
      ...wf,
      tasks: wf.tasks.map((t, idx) => ({
        ...t,
        status: idx === 0 ? 'completed_demo' : 'blocked',
      })),
    };

    const progress = calculateWorkflowProgress(updated, new Date('2026-12-20T00:00:00Z'));
    assert.equal(progress.totalTasks, 2);
    assert.equal(progress.completedDraftTasks, 1);
    assert.equal(progress.blockedDraftTasks, 1);
    assert.equal(progress.completionPct, 50);
    assert.equal(progress.plannedDurationDays, 10);
    assert.equal(progress.overduePlannedMilestones, 1);
    assert.equal(progress.executionStatus, 'NOT_EXECUTED');
  });
});

describe('Phase 6 Orchestration, Approvals, Isolation & Zero Operational Mutations', () => {
  it('enforces approval lifecycle, org/division isolation, and zero Phase 3 task mutations', async () => {
    const companyRepos = createInMemoryDemoRepositories(createDemoDatasetSnapshot());
    const wfRepo = new InMemoryDemoWorkflowRepository(
      createDemoWorkflowSeed(CANONICAL_ORGANIZATION_ID),
    );
    const orchestrator = new WorkflowOrchestrator({
      workflowRepository: wfRepo,
      companyRepositories: companyRepos,
    });

    const baseCtx = {
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'] as const,
      divisionScope: 'all' as const,
    };

    const beforeOperationalTasks = await companyRepos.tasks.list(baseCtx);

    // Generate from AI Executive Advisor (Phase 5 reuse)
    const generated = await orchestrator.generateWorkflow({
      requestId: 'req_gen_wf_cfo',
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'adziink',
      sourceType: WorkflowSourceType.ExecutiveAgent,
      agentId: 'ai-cfo',
      prompt: 'Plan invoicing follow-up workflow',
      createdBy: 'test-ceo',
    });

    assert.equal(generated.status, WorkflowState.Draft);
    assert.equal(generated.executionEnabled, false);
    assert.equal(generated.executionStatus, 'NOT_EXECUTED');
    assert.equal(generated.mode, 'DEMO_WORKFLOW');

    // Submit -> Request Changes -> Resubmit -> Approve
    const submitted = await orchestrator.submitForApproval(
      generated.workflowId,
      baseCtx,
      'test-ceo',
      'Ready for review',
    );
    assert.equal(submitted.status, WorkflowState.PendingApproval);

    const reviewer = assertCanReviewWorkflow(TEST_OWNER_AUTH_CONTEXT);

    const changesReq = await orchestrator.requestChanges(
      generated.workflowId,
      baseCtx,
      reviewer,
      'Clarify milestone dates',
    );
    assert.equal(changesReq.status, WorkflowState.Draft);
    assert.equal(changesReq.approvalStatus, WorkflowApprovalStatus.ChangesRequested);

    await orchestrator.submitForApproval(generated.workflowId, baseCtx, 'test-ceo', 'Resubmitted');
    const approved = await orchestrator.approveWorkflow(
      generated.workflowId,
      baseCtx,
      reviewer,
      'Approved plan only',
    );
    assert.equal(approved.status, WorkflowState.Approved);
    assert.equal(approved.executionEnabled, false);
    assert.equal(approved.executionStatus, 'NOT_EXECUTED');
    assert.equal(approved.approvalHistory[0].executionTriggered, false);

    // Reject workflow test
    const tplDraft = await orchestrator.generateWorkflow({
      requestId: 'req_reject_test',
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'tamkin_express',
      sourceType: WorkflowSourceType.Template,
      templateId: 'tpl-uae-company-setup-conversion',
      createdBy: 'test-ceo',
    });
    await orchestrator.submitForApproval(tplDraft.workflowId, baseCtx, 'test-ceo');
    const rejected = await orchestrator.rejectWorkflow(
      tplDraft.workflowId,
      baseCtx,
      reviewer,
      'Defer to next quarter',
    );
    assert.equal(rejected.status, WorkflowState.Rejected);

    // Foreign organization sees zero workflows
    const foreignList = await orchestrator.listWorkflows({
      organizationId: 'org-other-tenant',
      authorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'all',
    });
    assert.equal(foreignList.length, 0);

    // Division isolation: Tamkin scope excludes Adziink workflows
    const tamkinOnly = await orchestrator.listWorkflows({
      organizationId: CANONICAL_ORGANIZATION_ID,
      authorizedDivisions: ['adziink', 'tamkin_express'],
      divisionScope: 'tamkin_express',
    });
    assert.ok(tamkinOnly.every((w) => w.divisionId === 'tamkin_express'));

    // Authorization check: fails closed for unauthenticated and non-approving roles
    assert.throws(() =>
      assertCanReviewWorkflow({
        authenticated: false,
        authMode: 'unauthenticated',
        actorId: 'anon',
        role: 'analyst',
        organizationId: CANONICAL_ORGANIZATION_ID,
        allowedDivisions: ['adziink', 'tamkin_express'],
        accountStatus: 'active',
      }),
    );
    assert.throws(() =>
      assertCanReviewWorkflow({
        ...TEST_OWNER_AUTH_CONTEXT,
        role: 'analyst',
      }),
    );
    assert.throws(() =>
      assertCanReviewWorkflow({
        ...TEST_OWNER_AUTH_CONTEXT,
        role: 'manager',
      }),
    );

    // Phase 3 operational task repository remains completely untouched
    const afterOperationalTasks = await companyRepos.tasks.list(baseCtx);
    assert.equal(afterOperationalTasks.length, beforeOperationalTasks.length);
  });
});

describe('Phase 6 Workflow API HTTP Integration', () => {
  it('serves all workflow endpoints with validation, authorization, and state transition checks', async () => {
    const app = createApiApp({
      tokenVerifier: createTestTokenVerifier({
        [TEST_OWNER_TOKEN]: TEST_OWNER_CLAIMS,
        'test-analyst-token': {
          ...TEST_OWNER_CLAIMS,
          uid: 'uid-test-analyst-01',
          role: 'analyst',
        },
      }),
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // List seeded workflows
      const listRes = await fetch(`${baseUrl}/api/workflows`, { headers: TEST_OWNER_HEADERS });
      assert.equal(listRes.status, 200);
      const listJson = (await listRes.json()) as {
        mode: string;
        executionEnabled: boolean;
        executionStatus: string;
        count: number;
      };
      assert.equal(listJson.mode, 'DEMO_WORKFLOW');
      assert.equal(listJson.executionEnabled, false);
      assert.equal(listJson.executionStatus, 'NOT_EXECUTED');
      assert.equal(listJson.count, 5);

      // Pending approvals static route
      const pendingRes = await fetch(`${baseUrl}/api/workflows/approvals/pending`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(pendingRes.status, 200);
      const pendingJson = (await pendingRes.json()) as { count: number };
      assert.equal(pendingJson.count, 1);

      // Templates static route
      const tplRes = await fetch(`${baseUrl}/api/workflows/templates`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(tplRes.status, 200);
      const tplJson = (await tplRes.json()) as { count: number };
      assert.equal(tplJson.count, 8);

      // Cross-org rejection
      const crossOrgRes = await fetch(`${baseUrl}/api/workflows?organizationId=org-evil-tenant`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(crossOrgRes.status, 403);

      // Create manual workflow
      const createRes = await fetch(`${baseUrl}/api/workflows`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          title: 'HTTP Test Workflow',
          divisionId: 'adziink',
          department: 'technology',
          priority: 'high',
          tasks: [
            { taskId: 't1', title: 'Draft spec', departmentId: 'technology', proposedDueDate: '2026-12-28' },
            {
              taskId: 't2',
              title: 'Review spec',
              departmentId: 'technology',
              proposedDueDate: '2026-12-30',
              dependencies: ['t1'],
            },
          ],
        }),
      });
      assert.equal(createRes.status, 201);
      const created = ((await createRes.json()) as { data: WorkflowRecord }).data;
      assert.equal(created.status, 'DRAFT');

      // Progress & Dependencies endpoints
      const progRes = await fetch(`${baseUrl}/api/workflows/${created.workflowId}/progress`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(progRes.status, 200);
      const depRes = await fetch(`${baseUrl}/api/workflows/${created.workflowId}/dependencies`, {
        headers: TEST_OWNER_HEADERS,
      });
      assert.equal(depRes.status, 200);

      // Reject circular dependency update via PATCH
      const cycleRes = await fetch(`${baseUrl}/api/workflows/${created.workflowId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          tasks: [
            { taskId: 't1', title: 'A', departmentId: 'technology', proposedDueDate: '2026-12-28', dependencies: ['t2'] },
            { taskId: 't2', title: 'B', departmentId: 'technology', proposedDueDate: '2026-12-30', dependencies: ['t1'] },
          ],
        }),
      });
      assert.equal(cycleRes.status, 400);

      // Reject invalid transition DRAFT -> APPROVED
      const badTransition = await fetch(`${baseUrl}/api/workflows/${created.workflowId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({ status: 'APPROVED' }),
      });
      assert.equal(badTransition.status, 409);

      // Submit workflow
      const submitRes = await fetch(`${baseUrl}/api/workflows/${created.workflowId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({ comments: 'Submit via HTTP' }),
      });
      assert.equal(submitRes.status, 200);

      // Approve WITHOUT verified approval:decide role (analyst + spoofed preview header) -> 403
      const unauthApprove = await fetch(`${baseUrl}/api/workflows/${created.workflowId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-analyst-token',
          'x-demo-workflow-role': 'ceo_preview',
        },
        body: JSON.stringify({}),
      });
      assert.equal(unauthApprove.status, 403);

      // Approve WITH verified owner token -> 200 (still NOT_EXECUTED)
      const okApprove = await fetch(`${baseUrl}/api/workflows/${created.workflowId}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...TEST_OWNER_HEADERS,
        },
        body: JSON.stringify({ comments: 'Approved planning blueprint' }),
      });
      assert.equal(okApprove.status, 200);
      const approvedData = ((await okApprove.json()) as { data: WorkflowRecord }).data;
      assert.equal(approvedData.status, 'APPROVED');
      assert.equal(approvedData.executionStatus, 'NOT_EXECUTED');
      assert.equal(approvedData.executionEnabled, false);

      // Generate via CEO Intelligence
      const genRes = await fetch(`${baseUrl}/api/workflows/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TEST_OWNER_HEADERS },
        body: JSON.stringify({
          sourceType: 'ceo_intelligence',
          divisionScope: 'all',
          prompt: 'Close monthly revenue gap',
        }),
      });
      assert.equal(genRes.status, 201);
      const genData = ((await genRes.json()) as { data: WorkflowRecord }).data;
      assert.equal(genData.status, 'DRAFT');
      assert.equal(genData.executionStatus, 'NOT_EXECUTED');
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});
