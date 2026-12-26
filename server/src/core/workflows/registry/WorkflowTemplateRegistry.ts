import type { Department, DivisionAssignment } from '../../../../../shared/domain/models';
import type { WorkflowPriority } from '../types/workflow';

export interface WorkflowTemplateTaskSpec {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly departmentId: Department['key'];
  readonly priority: WorkflowPriority;
  readonly estimatedEffort: string;
  readonly dayOffset: number;
  readonly dependsOnKeys: readonly string[];
  readonly milestoneKey: string;
}

export interface WorkflowTemplateMilestoneSpec {
  readonly key: string;
  readonly title: string;
  readonly dayOffset: number;
  readonly successCriteria: string;
}

export interface WorkflowTemplate {
  readonly templateId: string;
  readonly name: string;
  readonly description: string;
  readonly divisionId: DivisionAssignment;
  readonly primaryDepartment: Department['key'] | 'company';
  readonly objective: string;
  readonly priority: WorkflowPriority;
  readonly plannedDurationDays: number;
  readonly isDemoTemplate: true;
  readonly milestones: readonly WorkflowTemplateMilestoneSpec[];
  readonly tasks: readonly WorkflowTemplateTaskSpec[];
  readonly successCriteria: readonly string[];
  readonly risks: readonly string[];
  readonly assumptions: readonly string[];
}

export const WORKFLOW_TEMPLATES: readonly WorkflowTemplate[] = [
  {
    templateId: 'tpl-digital-marketing-acquisition',
    name: 'Digital Marketing Client Acquisition',
    description:
      'DEMO template for acquiring and qualifying UAE B2B digital marketing retainer clients for Adziink.',
    divisionId: 'adziink',
    primaryDepartment: 'marketing',
    objective: 'Generate qualified retainer inquiries and advance proposals toward signed bookings.',
    priority: 'high',
    plannedDurationDays: 28,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Offer & ICP Sign-off', dayOffset: 5, successCriteria: 'Approved campaign brief and target sector list.' },
      { key: 'm2', title: 'Campaign Launch Readiness', dayOffset: 14, successCriteria: 'Creatives and tracking plan reviewed by human lead.' },
      { key: 'm3', title: 'Qualified Pipeline Review', dayOffset: 28, successCriteria: 'Qualified lead batch handed off to sales review.' },
    ],
    tasks: [
      { key: 't1', title: 'Define target sector ICP and retainer offer', description: 'Finalize priority UAE SME verticals and retainer packaging.', departmentId: 'marketing', priority: 'high', estimatedEffort: '6h', dayOffset: 4, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Draft paid search and social creative brief', description: 'Prepare ad copy drafts for human compliance review.', departmentId: 'marketing', priority: 'medium', estimatedEffort: '8h', dayOffset: 10, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't3', title: 'Configure demo tracking checklist', description: 'Document conversion events and attribution rules.', departmentId: 'technology', priority: 'medium', estimatedEffort: '4h', dayOffset: 12, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't4', title: 'Prepare sales qualification script', description: 'Align lead scoring and discovery questions with Sales.', departmentId: 'sales', priority: 'high', estimatedEffort: '4h', dayOffset: 18, dependsOnKeys: ['t2'], milestoneKey: 'm3' },
      { key: 't5', title: 'Review campaign pacing and lead quality', description: 'Compile weekly CPL and SQL summary for CEO review.', departmentId: 'marketing', priority: 'high', estimatedEffort: '3h', dayOffset: 28, dependsOnKeys: ['t3', 't4'], milestoneKey: 'm3' },
    ],
    successCriteria: ['Brief approved by Marketing Lead before spending', 'Minimum SQL qualification criteria documented'],
    risks: ['Ad budget requires explicit human approval', 'Demo planning metrics do not reflect live auction costs'],
    assumptions: ['Adziink creative capacity is available during the 4-week window'],
  },
  {
    templateId: 'tpl-uae-company-setup-conversion',
    name: 'UAE Company Setup Lead Conversion',
    description:
      'DEMO template for converting mainland/freezone company setup inquiries for Tamkin Express.',
    divisionId: 'tamkin_express',
    primaryDepartment: 'sales',
    objective: 'Standardize consultation, fee quoting, and document readiness for formation leads.',
    priority: 'critical',
    plannedDurationDays: 21,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Jurisdiction Scoping', dayOffset: 4, successCriteria: 'Mainland vs. freezone recommendation drafted.' },
      { key: 'm2', title: 'Proposal & Fee Approval', dayOffset: 10, successCriteria: 'Itemized AED quote reviewed by finance.' },
      { key: 'm3', title: 'Formation Readiness Gate', dayOffset: 21, successCriteria: 'Client checklist signed off for PRO intake.' },
    ],
    tasks: [
      { key: 't1', title: 'Review business activity and jurisdiction options', description: 'Compare mainland vs. freezone licensing requirements.', departmentId: 'operations', priority: 'high', estimatedEffort: '4h', dayOffset: 4, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Draft itemized setup fee schedule (AED)', description: 'Verify government vs. consultancy fee breakdown.', departmentId: 'finance', priority: 'high', estimatedEffort: '3h', dayOffset: 8, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't3', title: 'Prepare commercial proposal draft', description: 'Assemble scope, timeline, and renewal terms for review.', departmentId: 'sales', priority: 'critical', estimatedEffort: '5h', dayOffset: 10, dependsOnKeys: ['t2'], milestoneKey: 'm2' },
      { key: 't4', title: 'Compile KYC & compliance document checklist', description: 'Document required client items pending human intake.', departmentId: 'operations', priority: 'high', estimatedEffort: '3h', dayOffset: 18, dependsOnKeys: ['t3'], milestoneKey: 'm3' },
      { key: 't5', title: 'Flag post-incorporation digital cross-sell opportunity', description: 'Log referral readiness for Adziink review.', departmentId: 'sales', priority: 'medium', estimatedEffort: '1h', dayOffset: 21, dependsOnKeys: ['t4'], milestoneKey: 'm3' },
    ],
    successCriteria: ['Itemized quote verified in integer-fils breakdown', 'Zero external client submissions made automatically'],
    risks: ['Regulatory timelines vary by UAE authority', 'Missing KYC documents delay setup start'],
    assumptions: ['Tamkin Express PRO capacity supports intake scheduling'],
  },
  {
    templateId: 'tpl-software-project-delivery',
    name: 'Website and Software Project Delivery',
    description:
      'DEMO template for fixed-scope web and software engineering projects in Adziink.',
    divisionId: 'adziink',
    primaryDepartment: 'technology',
    objective: 'Deliver milestone-gated software builds on schedule with clean acceptance criteria.',
    priority: 'high',
    plannedDurationDays: 35,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Architecture & Scope Freeze', dayOffset: 7, successCriteria: 'Technical spec and acceptance checklist approved.' },
      { key: 'm2', title: 'Core Build & QA Review', dayOffset: 24, successCriteria: 'Internal staging walkthrough passed.' },
      { key: 'm3', title: 'Handover & Invoice Trigger', dayOffset: 35, successCriteria: 'Client acceptance memo drafted for approval.' },
    ],
    tasks: [
      { key: 't1', title: 'Document system architecture & scope boundary', description: 'Define deliverables, out-of-scope items, and dependencies.', departmentId: 'technology', priority: 'critical', estimatedEffort: '10h', dayOffset: 7, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Draft UI wireframes and component spec', description: 'Review layout hierarchy with stakeholder.', departmentId: 'technology', priority: 'high', estimatedEffort: '12h', dayOffset: 14, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't3', title: 'Complete core implementation plan & QA matrix', description: 'List test cases and security validation steps.', departmentId: 'technology', priority: 'high', estimatedEffort: '20h', dayOffset: 24, dependsOnKeys: ['t2'], milestoneKey: 'm2' },
      { key: 't4', title: 'Prepare milestone acceptance and billing memo', description: 'Link deliverable completion to invoicing stage.', departmentId: 'finance', priority: 'medium', estimatedEffort: '2h', dayOffset: 32, dependsOnKeys: ['t3'], milestoneKey: 'm3' },
      { key: 't5', title: 'Draft launch & handover checklist', description: 'Confirm documentation, ownership, and support SLA.', departmentId: 'operations', priority: 'medium', estimatedEffort: '4h', dayOffset: 35, dependsOnKeys: ['t3'], milestoneKey: 'm3' },
    ],
    successCriteria: ['Zero scope creep without change-request approval', 'All QA checks signed off before handover'],
    risks: ['Delayed client content stalls milestone invoicing'],
    assumptions: ['Dedicated developer hours reserved across 5 weeks'],
  },
  {
    templateId: 'tpl-client-onboarding',
    name: 'Client Onboarding',
    description:
      'DEMO standardized onboarding checklist spanning Tamkin Express and Adziink accounts.',
    divisionId: 'shared',
    primaryDepartment: 'operations',
    objective: 'Ensure every newly signed client transitions smoothly into delivery with clear ownership.',
    priority: 'medium',
    plannedDurationDays: 14,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Internal Handoff Complete', dayOffset: 3, successCriteria: 'Sales-to-delivery brief reviewed.' },
      { key: 'm2', title: 'Kickoff & Access Ready', dayOffset: 14, successCriteria: 'Workspace setup checklist confirmed.' },
    ],
    tasks: [
      { key: 't1', title: 'Compile signed scope and commercial terms summary', description: 'Summarize commitments and billing schedule.', departmentId: 'sales', priority: 'high', estimatedEffort: '2h', dayOffset: 3, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Verify initial invoice readiness', description: 'Check booking vs. invoice stage tracking.', departmentId: 'finance', priority: 'medium', estimatedEffort: '2h', dayOffset: 6, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't3', title: 'Prepare kickoff agenda and delivery timeline', description: 'Draft milestones and communication cadence.', departmentId: 'operations', priority: 'medium', estimatedEffort: '3h', dayOffset: 14, dependsOnKeys: ['t1', 't2'], milestoneKey: 'm2' },
    ],
    successCriteria: ['Clear account lead assigned by human manager', 'Timeline communicated after approval'],
    risks: ['Incomplete handoff notes cause rework'],
    assumptions: ['Standard contract signed offline before onboarding'],
  },
  {
    templateId: 'tpl-monthly-seo-delivery',
    name: 'Monthly SEO Campaign Delivery',
    description:
      'DEMO recurring monthly SEO execution cycle for Adziink retainer clients.',
    divisionId: 'adziink',
    primaryDepartment: 'marketing',
    objective: 'Maintain predictable monthly technical, content, and reporting deliverables.',
    priority: 'medium',
    plannedDurationDays: 30,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Audit & Content Plan', dayOffset: 7, successCriteria: 'Keyword and technical priorities set.' },
      { key: 'm2', title: 'Execution & Reporting', dayOffset: 30, successCriteria: 'Monthly performance draft prepared for review.' },
    ],
    tasks: [
      { key: 't1', title: 'Draft monthly technical SEO audit checklist', description: 'Prioritize crawl, speed, and schema checks.', departmentId: 'marketing', priority: 'medium', estimatedEffort: '4h', dayOffset: 7, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Plan 4 target landing/content briefs', description: 'Align topics with commercial search intent.', departmentId: 'marketing', priority: 'medium', estimatedEffort: '6h', dayOffset: 15, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't3', title: 'Prepare monthly performance summary draft', description: 'Summarize demo KPI variance for account review.', departmentId: 'marketing', priority: 'medium', estimatedEffort: '3h', dayOffset: 30, dependsOnKeys: ['t2'], milestoneKey: 'm2' },
    ],
    successCriteria: ['Monthly report reviewed prior to client share'],
    risks: ['Slow client approval delays content publishing'],
    assumptions: ['Retainer scope remains fixed at 4 briefs/month'],
  },
  {
    templateId: 'tpl-client-retention-upsell',
    name: 'Client Retention and Upselling',
    description:
      'DEMO workflow for license renewal check-ins and Tamkin Express to Adziink cross-sell planning.',
    divisionId: 'shared',
    primaryDepartment: 'sales',
    objective: 'Protect recurring revenue and identify expansion opportunities 60 days ahead of renewal.',
    priority: 'high',
    plannedDurationDays: 30,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Account Health Review', dayOffset: 10, successCriteria: 'Renewal risk list compiled.' },
      { key: 'm2', title: 'Expansion Proposals Drafted', dayOffset: 30, successCriteria: 'Approved cross-sell briefs ready for human outreach.' },
    ],
    tasks: [
      { key: 't1', title: 'Audit accounts with upcoming renewals or SLA risks', description: 'Flag at-risk delivery projects affecting retention.', departmentId: 'operations', priority: 'high', estimatedEffort: '4h', dayOffset: 10, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Draft retention mitigation plans for at-risk accounts', description: 'Define human check-in priorities.', departmentId: 'operations', priority: 'high', estimatedEffort: '4h', dayOffset: 18, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't3', title: 'Prepare Adziink digital add-on proposal drafts', description: 'Pair setup renewals with marketing/web packages.', departmentId: 'sales', priority: 'medium', estimatedEffort: '5h', dayOffset: 30, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
    ],
    successCriteria: ['Zero automated client outreach triggered'],
    risks: ['Unresolved delivery bottlenecks weaken upsell timing'],
    assumptions: ['Account leads review proposals prior to contact'],
  },
  {
    templateId: 'tpl-finance-monthly-reporting',
    name: 'Finance and Monthly Reporting',
    description:
      'DEMO monthly close and executive financial reconciliation workflow preserving division attribution.',
    divisionId: 'shared',
    primaryDepartment: 'finance',
    objective: 'Reconcile booked, invoiced, collected, and recognized AED figures accurately each month.',
    priority: 'high',
    plannedDurationDays: 10,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Ledger Reconciliation', dayOffset: 5, successCriteria: 'Division attribution checked in integer fils.' },
      { key: 'm2', title: 'CEO Executive Pack', dayOffset: 10, successCriteria: 'Board summary ready for owner review.' },
    ],
    tasks: [
      { key: 't1', title: 'Reconcile booked vs. invoiced stage variance', description: 'Identify signed deals awaiting billing.', departmentId: 'finance', priority: 'high', estimatedEffort: '4h', dayOffset: 4, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Compile aged receivables follow-up list', description: 'List overdue invoices for human review (no reminders sent).', departmentId: 'finance', priority: 'high', estimatedEffort: '3h', dayOffset: 6, dependsOnKeys: ['t1'], milestoneKey: 'm1' },
      { key: 't3', title: 'Draft monthly AED 83,333 pacing executive brief', description: 'Highlight division contributions separately.', departmentId: 'finance', priority: 'medium', estimatedEffort: '3h', dayOffset: 10, dependsOnKeys: ['t1', 't2'], milestoneKey: 'm2' },
    ],
    successCriteria: ['Exact integer-fils reconciliation across both divisions'],
    risks: ['Pending approvals may alter recognized timing'],
    assumptions: ['Source ledger records remain read-only during review'],
  },
  {
    templateId: 'tpl-internal-ops-improvement',
    name: 'Internal Operational Improvement',
    description:
      'DEMO workflow for documenting SOP bottlenecks, eliminating rework, and improving SLA adherence.',
    divisionId: 'shared',
    primaryDepartment: 'operations',
    objective: 'Resolve recurring cross-department bottlenecks with measurable process checkpoints.',
    priority: 'medium',
    plannedDurationDays: 21,
    isDemoTemplate: true,
    milestones: [
      { key: 'm1', title: 'Root Cause Assessment', dayOffset: 7, successCriteria: 'Top 3 bottlenecks prioritized.' },
      { key: 'm2', title: 'SOP Revision Drafted', dayOffset: 21, successCriteria: 'Updated checklist ready for owner sign-off.' },
    ],
    tasks: [
      { key: 't1', title: 'Review overdue tasks and blocked handoffs', description: 'Categorize delays by department and root cause.', departmentId: 'operations', priority: 'medium', estimatedEffort: '4h', dayOffset: 7, dependsOnKeys: [], milestoneKey: 'm1' },
      { key: 't2', title: 'Draft updated SOP and escalation rules', description: 'Clarify human approval gates and ownership.', departmentId: 'operations', priority: 'medium', estimatedEffort: '6h', dayOffset: 16, dependsOnKeys: ['t1'], milestoneKey: 'm2' },
      { key: 't3', title: 'Schedule retrospective review agenda', description: 'Prepare KPI comparison metrics for next cycle.', departmentId: 'technology', priority: 'low', estimatedEffort: '2h', dayOffset: 21, dependsOnKeys: ['t2'], milestoneKey: 'm2' },
    ],
    successCriteria: ['SOP draft approved by Operations Lead before rollout'],
    risks: ['Low adoption if team capacity is constrained'],
    assumptions: ['Historical task metrics represent illustrative demo data'],
  },
];

export class WorkflowTemplateRegistry {
  list(divisionScope?: 'all' | 'adziink' | 'tamkin_express'): readonly WorkflowTemplate[] {
    if (!divisionScope || divisionScope === 'all') return WORKFLOW_TEMPLATES;
    return WORKFLOW_TEMPLATES.filter(
      (t) => t.divisionId === 'shared' || t.divisionId === divisionScope,
    );
  }

  getById(templateId: string): WorkflowTemplate | null {
    return WORKFLOW_TEMPLATES.find((t) => t.templateId === templateId) ?? null;
  }
}

export const workflowTemplateRegistry = new WorkflowTemplateRegistry();
