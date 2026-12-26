import { TaskPriorityEnum } from '../../../../../shared/domain/models';
import { formatFilsAsAed } from '../../../../../shared/domain/money';
import type {
  CompanyContextSnapshot,
  ProposedStrategy,
  RevenueGapReport,
} from '../types/intelligence';

export function buildProposedStrategies(
  context: CompanyContextSnapshot,
  revenueGap: RevenueGapReport,
): ProposedStrategy[] {
  const strategies: ProposedStrategy[] = [];
  const scope = context.divisionScope;

  if (scope === 'all' || scope === 'tamkin_express') {
    const tmk = revenueGap.divisionContribution.find((d) => d.divisionId === 'tamkin_express');
    strategies.push({
      id: 'STR-TAMKIN-SETUP',
      title: 'UAE Company Setup Conversion & Renewal Engine',
      businessProblem: tmk
        ? `Tamkin Express remains ${formatFilsAsAed(tmk.remainingTargetFils)} below its annual planning target of ${formatFilsAsAed(tmk.planningTargetFils)}.`
        : 'Freezone and mainland lead conversion requires consistent qualification discipline.',
      strategicObjective:
        'Increase qualified incorporation consultations and lock in predictable license renewal revenue.',
      divisionId: 'tamkin_express',
      departmentKey: 'operations',
      expectedBusinessImpact:
        'Supports closing the Business Setup planning gap through higher close velocity and repeatable renewals.',
      priority: tmk?.isUnderperforming ? TaskPriorityEnum.Critical : TaskPriorityEnum.High,
      supportingEvidence: [
        `Tamkin Express active clients in demo context: ${context.divisions.find((d) => d.divisionId === 'tamkin_express')?.activeClientsCount ?? 0}`,
        `Tamkin Express remaining target: ${formatFilsAsAed(tmk?.remainingTargetFils ?? revenueGap.remainingAnnualTargetFils)}`,
      ],
      assumptions: [
        'Renewal outreach occurs via human-approved channels only.',
        'Target values reflect planning baselines rather than audited actuals.',
      ],
      risks: [
        'Government fee processing timelines can extend revenue recognition beyond invoice date.',
        'Overloading PRO staff may delay SLA milestones.',
      ],
      suggestedKpis: [
        'Qualified setup consultations per month',
        'Proposal-to-booking conversion rate',
        '90-day license renewal retention rate',
      ],
      successCriteria: [
        'Documented renewal calendar covering 100% of upcoming 90-day expiries',
        'Clear weekly booked vs. collected tracking for setup deals',
      ],
      proposedMilestones: [
        { milestone: 'Audit 90-day renewal pipeline and confirm fee tiers', targetWindow: 'Weeks 1–2' },
        { milestone: 'Standardize freezone vs. mainland qualification script', targetWindow: 'Weeks 3–4' },
        { milestone: 'Review monthly booked/collected conversion vs. planning target', targetWindow: 'Weeks 5–12' },
      ],
      estimatedTimeline: '90 days (draft planning horizon)',
      executionStatus: 'NOT_EXECUTED',
    });
  }

  if (scope === 'all' || scope === 'adziink') {
    const adz = revenueGap.divisionContribution.find((d) => d.divisionId === 'adziink');
    strategies.push({
      id: 'STR-ADZIINK-GROWTH',
      title: 'Adziink Retainer & Fixed-Scope Tech Packaging',
      businessProblem: adz
        ? `Adziink has ${formatFilsAsAed(adz.remainingTargetFils)} remaining toward its combined Marketing + Technology planning target of ${formatFilsAsAed(adz.planningTargetFils)}.`
        : 'Combining marketing retainers with scoped software delivery stabilizes monthly cash flow.',
      strategicObjective:
        'Convert digital marketing buyers into multi-quarter retainers and align software proposals to billable milestones.',
      divisionId: 'adziink',
      departmentKey: 'marketing',
      expectedBusinessImpact:
        'Improves predictability between booked commitments, invoiced milestones, and collected cash.',
      priority: TaskPriorityEnum.High,
      supportingEvidence: [
        `Adziink open leads in demo context: ${context.divisions.find((d) => d.divisionId === 'adziink')?.openLeadsCount ?? 0}`,
        `Booked-to-invoiced spread (scoped): ${formatFilsAsAed(revenueGap.bookedToInvoicedGapFils)}`,
      ],
      assumptions: [
        'Existing team capacity supports standardized portal templates without new hiring.',
        'Retainer pricing assumes UAE B2B market positioning.',
      ],
      risks: [
        'Scope creep in custom software builds can depress effective margin.',
        'Ad spend shifts require explicit owner approval before execution.',
      ],
      suggestedKpis: [
        'Monthly recurring marketing retainer value (AED)',
        'Software proposal turnaround time (days)',
        'Milestone invoice collection cycle (days)',
      ],
      successCriteria: [
        'Fixed-scope software template approved by Technology & Finance leads',
        'Monthly ad spend review tied to qualified B2B pipeline metrics',
      ],
      proposedMilestones: [
        { milestone: 'Package 3 tiered B2B digital marketing retainer scopes', targetWindow: 'Weeks 1–2' },
        { milestone: 'Standardize software milestone billing template', targetWindow: 'Weeks 3–4' },
        { milestone: 'Pilot cross-division proposal review on active pipeline', targetWindow: 'Weeks 5–8' },
      ],
      estimatedTimeline: '60–90 days (draft planning horizon)',
      executionStatus: 'NOT_EXECUTED',
    });
  }

  return strategies;
}
