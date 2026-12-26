import { TaskPriorityEnum } from '../../../../../shared/domain/models';
import { aedToFils, formatFilsAsAed } from '../../../../../shared/domain/money';
import type {
  CompanyContextSnapshot,
  RevenueGapReport,
  StrategicRecommendationItem,
} from '../types/intelligence';

/**
 * Generates practical, division-scoped recommendations grounded strictly in
 * measured demo records and planning targets. Never invents customer names or
 * claims actions were executed.
 */
export function generateRecommendations(
  context: CompanyContextSnapshot,
  revenueGap: RevenueGapReport,
): StrategicRecommendationItem[] {
  const recs: StrategicRecommendationItem[] = [];
  const scope = context.divisionScope;
  const includeTamkin = scope === 'all' || scope === 'tamkin_express';
  const includeAdziink = scope === 'all' || scope === 'adziink';

  if (includeTamkin) {
    const tmk = revenueGap.divisionContribution.find((d) => d.divisionId === 'tamkin_express');
    recs.push({
      id: 'REC-SETUP-ACQ',
      title: 'Focus UAE Company Setup Acquisition on High-Intent Freezone Packages',
      area: 'uae_company_setup',
      divisionId: 'tamkin_express',
      departmentKey: 'sales',
      priority: tmk?.isUnderperforming ? TaskPriorityEnum.Critical : TaskPriorityEnum.High,
      rationale: tmk
        ? `Tamkin Express currently has ${formatFilsAsAed(tmk.recognizedFils)} recognized against a ${formatFilsAsAed(tmk.planningTargetFils)} planning target (${formatFilsAsAed(tmk.remainingTargetFils)} remaining).`
        : 'Tamkin Express requires steady qualified founder inquiries to meet annual setup targets.',
      expectedImpactSummary:
        'Planning estimate: increase qualified setup consultations and speed deposit booking.',
      estimatedUpsideFils: aedToFils(80_000),
      evidenceRefs: ['FND-DIV-tamkin_express', 'FND-SALES-PIPELINE'],
      executionStatus: 'NOT_EXECUTED',
    });
  }

  if (includeAdziink) {
    const adz = revenueGap.divisionContribution.find((d) => d.divisionId === 'adziink');
    recs.push({
      id: 'REC-MKT-ACQ',
      title: 'Shift Digital Marketing Mix Toward B2B Retainers Over One-Off Ads',
      area: 'digital_marketing',
      divisionId: 'adziink',
      departmentKey: 'marketing',
      priority: TaskPriorityEnum.High,
      rationale: adz
        ? `Adziink shows ${formatFilsAsAed(adz.recognizedFils)} recognized of its ${formatFilsAsAed(adz.planningTargetFils)} planning target; recurring retainers reduce monthly revenue volatility.`
        : 'Recurring marketing retainers stabilize monthly run-rate predictability.',
      expectedImpactSummary:
        'Planning estimate: lift monthly recurring baseline across active UAE SME accounts.',
      estimatedUpsideFils: aedToFils(72_000),
      evidenceRefs: ['FND-DIV-adziink', 'FND-DEPT-marketing'],
      executionStatus: 'NOT_EXECUTED',
    });

    recs.push({
      id: 'REC-TECH-SALES',
      title: 'Productize Fixed-Scope Software & Client Portal Milestones',
      area: 'technology_sales',
      divisionId: 'adziink',
      departmentKey: 'technology',
      priority: TaskPriorityEnum.High,
      rationale:
        'Standardized milestone scoping shortens software proposal turnaround and aligns invoicing directly to delivery acceptance.',
      expectedImpactSummary:
        'Planning estimate: reduce booked-to-invoiced delay on software projects.',
      estimatedUpsideFils: aedToFils(60_000),
      evidenceRefs: ['FND-REV-STAGES', 'FND-DEPT-sales'],
      executionStatus: 'NOT_EXECUTED',
    });
  }

  if (scope === 'all') {
    recs.push({
      id: 'REC-CROSS-UPSELL',
      title: 'Formalize Tamkin Express → Adziink Post-Incorporation Retention & Upsell',
      area: 'client_retention_upsell',
      divisionId: 'shared',
      departmentKey: 'sales',
      priority: TaskPriorityEnum.High,
      rationale:
        'Active clients onboarded for UAE licensing naturally require web presence, digital marketing, and operational software shortly after formation.',
      expectedImpactSummary:
        'Planning estimate: raise cross-division account value while keeping acquisition cost lower.',
      estimatedUpsideFils: aedToFils(55_000),
      evidenceRefs: ['FND-SALES-PIPELINE', 'FND-REV-GAP'],
      executionStatus: 'NOT_EXECUTED',
    });
  }

  if (revenueGap.bookedToInvoicedGapFils > 0 || revenueGap.invoicedToCollectedGapFils > 0) {
    recs.push({
      id: 'REC-PIPELINE-CASH',
      title: 'Tighten Proposal-to-Collection Discipline Across Open Deals',
      area: 'sales_pipeline',
      divisionId: scope === 'all' ? 'shared' : scope,
      departmentKey: 'finance',
      priority: TaskPriorityEnum.Medium,
      rationale: `Current demo records show ${formatFilsAsAed(revenueGap.bookedToInvoicedGapFils)} booked-not-invoiced and ${formatFilsAsAed(revenueGap.invoicedToCollectedGapFils)} invoiced-not-collected.`,
      expectedImpactSummary:
        'Accelerate conversion from signed deal value into collected cash without discounting.',
      estimatedUpsideFils: revenueGap.invoicedToCollectedGapFils,
      evidenceRefs: ['FND-REV-STAGES'],
      executionStatus: 'NOT_EXECUTED',
    });
  }

  return recs;
}
