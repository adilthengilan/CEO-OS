import {
  CANONICAL_ORGANIZATION_ID,
  filterByOrganizationAndDivision,
} from '../../../../../shared/domain/isolation';
import type { CanonicalDivisionId, DivisionFilterScope } from '../../../../../shared/domain/models';
import { buildWorkflowFromTemplate } from '../engine/WorkflowPlanner';
import { workflowTemplateRegistry } from '../registry/WorkflowTemplateRegistry';
import {
  WorkflowApprovalStatus,
  WorkflowSourceType,
  WorkflowState,
  type WorkflowRecord,
} from '../types/workflow';

export interface WorkflowQueryContext {
  readonly organizationId: string;
  readonly authorizedDivisions: readonly CanonicalDivisionId[];
  readonly divisionScope?: DivisionFilterScope;
  readonly status?: WorkflowState;
}

export interface WorkflowRepository {
  list(ctx: WorkflowQueryContext): Promise<WorkflowRecord[]>;
  getById(workflowId: string, ctx: WorkflowQueryContext): Promise<WorkflowRecord | null>;
  save(workflow: WorkflowRecord): Promise<WorkflowRecord>;
  listPendingApprovals(ctx: WorkflowQueryContext): Promise<WorkflowRecord[]>;
}

/**
 * Creates clearly labeled DEMO seed workflows covering multiple lifecycle stages.
 * Completely separate from Phase 3 operational TaskRepository.
 */
export function createDemoWorkflowSeed(
  organizationId: string = CANONICAL_ORGANIZATION_ID,
): WorkflowRecord[] {
  const base = new Date('2026-12-20T09:00:00.000Z');
  const templates = workflowTemplateRegistry.list();

  // 1. UAE Company Setup Lead Conversion — PENDING_APPROVAL
  const wf1 = buildWorkflowFromTemplate({
    template: templates[1],
    organizationId,
    createdBy: 'AI Business Setup Advisor (DEMO)',
    sourceType: WorkflowSourceType.ExecutiveAgent,
    sourceReference: 'ai-business-setup',
    baseDate: base,
  });
  const seeded1: WorkflowRecord = {
    ...wf1,
    workflowId: 'wf-demo-setup-01',
    status: WorkflowState.PendingApproval,
    approvalStatus: WorkflowApprovalStatus.Pending,
    dataOrigin: 'demo_seed',
    tasks: wf1.tasks.map((t) => ({ ...t, workflowId: 'wf-demo-setup-01' })),
    dependencies: wf1.dependencies.map((d) => ({
      ...d,
      taskId: d.taskId.replace(wf1.workflowId, 'wf-demo-setup-01'),
      dependsOnTaskId: d.dependsOnTaskId.replace(wf1.workflowId, 'wf-demo-setup-01'),
    })),
    milestones: wf1.milestones.map((m) => ({
      ...m,
      milestoneId: m.milestoneId.replace(wf1.workflowId, 'wf-demo-setup-01'),
      linkedTaskIds: m.linkedTaskIds.map((id) => id.replace(wf1.workflowId, 'wf-demo-setup-01')),
    })),
    approvalHistory: [
      {
        approvalId: 'wapr-demo-01',
        workflowId: 'wf-demo-setup-01',
        requestedBy: 'CEO OS Planning Engine (DEMO)',
        decision: 'submitted',
        comments: 'Submitted Tamkin Express formation plan for human CEO review.',
        createdAt: '2026-12-21T10:00:00.000Z',
        organizationId,
        divisionId: 'tamkin_express',
        dataOrigin: 'demo_seed',
        authorizationPolicy: 'local_preview_demo_policy',
        executionTriggered: false,
      },
    ],
  };
  // Normalize internal task references to use seeded ID
  const norm1: WorkflowRecord = {
    ...seeded1,
    tasks: seeded1.tasks.map((t) => ({
      ...t,
      taskId: t.taskId.replace(wf1.workflowId, 'wf-demo-setup-01'),
      dependencies: t.dependencies.map((id) => id.replace(wf1.workflowId, 'wf-demo-setup-01')),
      milestoneId: t.milestoneId?.replace(wf1.workflowId, 'wf-demo-setup-01'),
    })),
  };

  // 2. Digital Marketing Client Acquisition — APPROVED (plan only)
  const wf2 = buildWorkflowFromTemplate({
    template: templates[0],
    organizationId,
    createdBy: 'AI CMO (DEMO)',
    sourceType: WorkflowSourceType.CeoIntelligence,
    sourceReference: 'req_demo_mkt_strategy',
    baseDate: base,
  });
  const norm2: WorkflowRecord = {
    ...wf2,
    workflowId: 'wf-demo-mkt-02',
    status: WorkflowState.Approved,
    approvalStatus: WorkflowApprovalStatus.Approved,
    dataOrigin: 'demo_seed',
    tasks: wf2.tasks.map((t) => ({
      ...t,
      taskId: t.taskId.replace(wf2.workflowId, 'wf-demo-mkt-02'),
      workflowId: 'wf-demo-mkt-02',
      approvalStatus: 'approved_plan',
      status: 'planned',
      dependencies: t.dependencies.map((id) => id.replace(wf2.workflowId, 'wf-demo-mkt-02')),
      milestoneId: t.milestoneId?.replace(wf2.workflowId, 'wf-demo-mkt-02'),
    })),
    dependencies: wf2.dependencies.map((d) => ({
      ...d,
      taskId: d.taskId.replace(wf2.workflowId, 'wf-demo-mkt-02'),
      dependsOnTaskId: d.dependsOnTaskId.replace(wf2.workflowId, 'wf-demo-mkt-02'),
    })),
    milestones: wf2.milestones.map((m) => ({
      ...m,
      milestoneId: m.milestoneId.replace(wf2.workflowId, 'wf-demo-mkt-02'),
      linkedTaskIds: m.linkedTaskIds.map((id) => id.replace(wf2.workflowId, 'wf-demo-mkt-02')),
    })),
    approvalHistory: [
      {
        approvalId: 'wapr-demo-02',
        workflowId: 'wf-demo-mkt-02',
        requestedBy: 'CEO OS Planning Engine (DEMO)',
        reviewedBy: 'CEO Demo Seed Reviewer',
        decision: 'approved',
        comments: 'Approved as planning blueprint only — no ad spend or external actions enabled.',
        createdAt: '2026-12-20T12:00:00.000Z',
        reviewedAt: '2026-12-21T09:00:00.000Z',
        organizationId,
        divisionId: 'adziink',
        dataOrigin: 'demo_seed',
        authorizationPolicy: 'local_preview_demo_policy',
        executionTriggered: false,
      },
    ],
  };

  // 3. Website and Software Project Delivery — BLOCKED (demo blocker visibility)
  const wf3 = buildWorkflowFromTemplate({
    template: templates[2],
    organizationId,
    createdBy: 'AI CTO (DEMO)',
    sourceType: WorkflowSourceType.ProposedStrategy,
    sourceReference: 'strat_portal_delivery',
    baseDate: new Date('2026-11-25T09:00:00.000Z'),
  });
  const norm3: WorkflowRecord = {
    ...wf3,
    workflowId: 'wf-demo-tech-03',
    status: WorkflowState.Blocked,
    approvalStatus: WorkflowApprovalStatus.Approved,
    dataOrigin: 'demo_seed',
    tasks: wf3.tasks.map((t, idx) => ({
      ...t,
      taskId: t.taskId.replace(wf3.workflowId, 'wf-demo-tech-03'),
      workflowId: 'wf-demo-tech-03',
      approvalStatus: 'approved_plan',
      status: idx === 0 ? 'completed_demo' : idx === 1 ? 'blocked' : 'planned',
      dependencies: t.dependencies.map((id) => id.replace(wf3.workflowId, 'wf-demo-tech-03')),
      milestoneId: t.milestoneId?.replace(wf3.workflowId, 'wf-demo-tech-03'),
    })),
    dependencies: wf3.dependencies.map((d) => ({
      ...d,
      taskId: d.taskId.replace(wf3.workflowId, 'wf-demo-tech-03'),
      dependsOnTaskId: d.dependsOnTaskId.replace(wf3.workflowId, 'wf-demo-tech-03'),
    })),
    milestones: wf3.milestones.map((m, idx) => ({
      ...m,
      milestoneId: m.milestoneId.replace(wf3.workflowId, 'wf-demo-tech-03'),
      linkedTaskIds: m.linkedTaskIds.map((id) => id.replace(wf3.workflowId, 'wf-demo-tech-03')),
      status: idx === 0 ? 'completed_demo' : 'overdue_planned',
    })),
  };

  // 4. Finance and Monthly Reporting — DRAFT
  const wf4 = buildWorkflowFromTemplate({
    template: templates[6],
    organizationId,
    createdBy: 'AI CFO (DEMO)',
    sourceType: WorkflowSourceType.ExecutiveAgent,
    sourceReference: 'ai-cfo',
    baseDate: base,
  });
  const norm4: WorkflowRecord = {
    ...wf4,
    workflowId: 'wf-demo-fin-04',
    status: WorkflowState.Draft,
    approvalStatus: WorkflowApprovalStatus.NotSubmitted,
    dataOrigin: 'demo_seed',
    tasks: wf4.tasks.map((t) => ({
      ...t,
      taskId: t.taskId.replace(wf4.workflowId, 'wf-demo-fin-04'),
      workflowId: 'wf-demo-fin-04',
      dependencies: t.dependencies.map((id) => id.replace(wf4.workflowId, 'wf-demo-fin-04')),
      milestoneId: t.milestoneId?.replace(wf4.workflowId, 'wf-demo-fin-04'),
    })),
    dependencies: wf4.dependencies.map((d) => ({
      ...d,
      taskId: d.taskId.replace(wf4.workflowId, 'wf-demo-fin-04'),
      dependsOnTaskId: d.dependsOnTaskId.replace(wf4.workflowId, 'wf-demo-fin-04'),
    })),
    milestones: wf4.milestones.map((m) => ({
      ...m,
      milestoneId: m.milestoneId.replace(wf4.workflowId, 'wf-demo-fin-04'),
      linkedTaskIds: m.linkedTaskIds.map((id) => id.replace(wf4.workflowId, 'wf-demo-fin-04')),
    })),
  };

  // 5. Client Onboarding — COMPLETED (demo artifact)
  const wf5 = buildWorkflowFromTemplate({
    template: templates[3],
    organizationId,
    createdBy: 'AI COO (DEMO)',
    sourceType: WorkflowSourceType.Template,
    sourceReference: templates[3].templateId,
    baseDate: new Date('2026-12-01T09:00:00.000Z'),
  });
  const norm5: WorkflowRecord = {
    ...wf5,
    workflowId: 'wf-demo-onb-05',
    status: WorkflowState.Completed,
    approvalStatus: WorkflowApprovalStatus.Approved,
    dataOrigin: 'demo_seed',
    tasks: wf5.tasks.map((t) => ({
      ...t,
      taskId: t.taskId.replace(wf5.workflowId, 'wf-demo-onb-05'),
      workflowId: 'wf-demo-onb-05',
      approvalStatus: 'approved_plan',
      status: 'completed_demo',
      dependencies: t.dependencies.map((id) => id.replace(wf5.workflowId, 'wf-demo-onb-05')),
      milestoneId: t.milestoneId?.replace(wf5.workflowId, 'wf-demo-onb-05'),
    })),
    dependencies: wf5.dependencies.map((d) => ({
      ...d,
      taskId: d.taskId.replace(wf5.workflowId, 'wf-demo-onb-05'),
      dependsOnTaskId: d.dependsOnTaskId.replace(wf5.workflowId, 'wf-demo-onb-05'),
    })),
    milestones: wf5.milestones.map((m) => ({
      ...m,
      milestoneId: m.milestoneId.replace(wf5.workflowId, 'wf-demo-onb-05'),
      linkedTaskIds: m.linkedTaskIds.map((id) => id.replace(wf5.workflowId, 'wf-demo-onb-05')),
      status: 'completed_demo',
    })),
  };

  return [norm1, norm2, norm3, norm4, norm5];
}

export class InMemoryDemoWorkflowRepository implements WorkflowRepository {
  private readonly store = new Map<string, WorkflowRecord>();

  constructor(initialRecords: readonly WorkflowRecord[] = []) {
    for (const wf of initialRecords) {
      this.store.set(wf.workflowId, wf);
    }
  }

  async list(ctx: WorkflowQueryContext): Promise<WorkflowRecord[]> {
    const all = Array.from(this.store.values());
    const scoped = filterByOrganizationAndDivision(all, {
      organizationId: ctx.organizationId,
      authorizedDivisions: ctx.authorizedDivisions,
      requestedScope: ctx.divisionScope ?? 'all',
      includeSharedInSingleDivision: false,
    });
    const filtered = ctx.status ? scoped.filter((w) => w.status === ctx.status) : scoped;
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getById(workflowId: string, ctx: WorkflowQueryContext): Promise<WorkflowRecord | null> {
    const found = this.store.get(workflowId);
    if (!found) return null;
    const allowed = filterByOrganizationAndDivision([found], {
      organizationId: ctx.organizationId,
      authorizedDivisions: ctx.authorizedDivisions,
      requestedScope: ctx.divisionScope ?? 'all',
      includeSharedInSingleDivision: true,
    });
    return allowed[0] ?? null;
  }

  async save(workflow: WorkflowRecord): Promise<WorkflowRecord> {
    this.store.set(workflow.workflowId, workflow);
    return workflow;
  }

  async listPendingApprovals(ctx: WorkflowQueryContext): Promise<WorkflowRecord[]> {
    return this.list({ ...ctx, status: WorkflowState.PendingApproval });
  }
}
