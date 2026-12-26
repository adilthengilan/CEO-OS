import { TaskPriorityEnum } from '../../../../../shared/domain/models';
import type {
  CompanyContextSnapshot,
  ProposedStrategy,
  ProposedTask,
} from '../types/intelligence';

function futureIsoDate(daysAhead: number, baseIso: string): string {
  const date = new Date(baseIso);
  date.setUTCDate(date.getUTCDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

/**
 * Breaks strategic context into structured proposed tasks.
 * Never writes to repositories or assigns real employees.
 */
export function buildProposedTasks(
  context: CompanyContextSnapshot,
  strategies: readonly ProposedStrategy[],
): ProposedTask[] {
  const tasks: ProposedTask[] = [];
  const baseDate = context.contextTimestamp;

  for (const strategy of strategies) {
    if (strategy.divisionId === 'tamkin_express') {
      tasks.push({
        id: 'PTSK-TMK-RENEWAL',
        title: 'Compile 90-day UAE license renewal review sheet',
        description:
          'Review demo client expiry windows and prepare renewal outreach drafts for human approval.',
        divisionId: 'tamkin_express',
        departmentKey: 'operations',
        suggestedRole: 'Head of Operations (Tamkin Express)',
        priority: TaskPriorityEnum.High,
        estimatedEffort: '4–6 hours',
        dueDateSuggestion: futureIsoDate(10, baseDate),
        dependencies: [],
        expectedOutcome: 'Verified renewal priority queue with fee estimates.',
        successCriteria: 'All upcoming 90-day accounts categorized by renewal readiness.',
        executionStatus: 'NOT_EXECUTED',
      });
      tasks.push({
        id: 'PTSK-TMK-QUALIFY',
        title: 'Standardize freezone vs. mainland lead qualification checklist',
        description:
          'Define discovery questions to route setup inquiries faster and estimate service value accurately.',
        divisionId: 'tamkin_express',
        departmentKey: 'sales',
        suggestedRole: 'Sales Lead',
        priority: TaskPriorityEnum.Medium,
        estimatedEffort: '3 hours',
        dueDateSuggestion: futureIsoDate(14, baseDate),
        dependencies: ['PTSK-TMK-RENEWAL'],
        expectedOutcome: 'Reusable qualification checklist attached to sales intake.',
        successCriteria: 'Checklist reviewed and approved by Operations and Sales leads.',
        executionStatus: 'NOT_EXECUTED',
      });
    }

    if (strategy.divisionId === 'adziink') {
      tasks.push({
        id: 'PTSK-ADZ-RETAINER',
        title: 'Draft 3 tiered B2B digital marketing retainer packages',
        description:
          'Outline deliverables, reporting cadence, and planning price bands aligned with AED 360K annual marketing target.',
        divisionId: 'adziink',
        departmentKey: 'marketing',
        suggestedRole: 'Growth & Marketing Lead (Adziink)',
        priority: TaskPriorityEnum.High,
        estimatedEffort: '6 hours',
        dueDateSuggestion: futureIsoDate(10, baseDate),
        dependencies: [],
        expectedOutcome: 'Proposal-ready retainer menu for SME sales reviews.',
        successCriteria: 'Owner sign-off on tier pricing and excluded ad spend.',
        executionStatus: 'NOT_EXECUTED',
      });
      tasks.push({
        id: 'PTSK-ADZ-MILESTONE',
        title: 'Define fixed-scope software delivery & billing milestones',
        description:
          'Map technical acceptance criteria directly to booked, invoiced, and collected checkpoints.',
        divisionId: 'adziink',
        departmentKey: 'technology',
        suggestedRole: 'Technology Lead (Adziink)',
        priority: TaskPriorityEnum.High,
        estimatedEffort: '5 hours',
        dueDateSuggestion: futureIsoDate(14, baseDate),
        dependencies: [],
        expectedOutcome: 'Standard milestone billing template for Technology proposals.',
        successCriteria: 'Zero ambiguous sign-off milestones across new software quotes.',
        executionStatus: 'NOT_EXECUTED',
      });
    }
  }

  if (context.operations.pendingApprovalsCount > 0) {
    tasks.push({
      id: 'PTSK-GOV-APPROVALS',
      title: 'Review pending executive approvals before any budget or policy shifts',
      description: `There are currently ${context.operations.pendingApprovalsCount} pending approval request(s) in scope requiring human sign-off.`,
      divisionId: context.divisionScope === 'all' ? 'shared' : context.divisionScope,
      departmentKey: 'finance',
      suggestedRole: 'Founder & CEO / Owner',
      priority: TaskPriorityEnum.Critical,
      estimatedEffort: '1–2 hours',
      dueDateSuggestion: futureIsoDate(5, baseDate),
      dependencies: [],
      expectedOutcome: 'Clear approve/reject decision trail recorded in audit log.',
      successCriteria: 'Zero unreviewed pending governance items older than 7 days.',
      executionStatus: 'NOT_EXECUTED',
    });
  }

  return tasks;
}
