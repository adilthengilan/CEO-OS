import type { IntegrationExecutionService } from '../integrations/IntegrationExecutionService';
import type { IntegrationRegistry } from '../integrations/IntegrationRegistry';
import { AutomationEngine } from './AutomationEngine';
import { InMemoryAutomationScheduler } from './AutomationScheduler';
import { AutomationValidator } from './AutomationValidator';
import { InMemoryAutomationRepository } from './InMemoryAutomationRepository';
import type { AutomationDefinition } from './types';

export * from './types';
export * from './AutomationValidator';
export * from './AutomationRepository';
export * from './InMemoryAutomationRepository';
export * from './AutomationScheduler';
export * from './AutomationEngine';

export interface AutomationSubsystem {
  readonly repository: InMemoryAutomationRepository;
  readonly validator: AutomationValidator;
  readonly scheduler: InMemoryAutomationScheduler;
  readonly engine: AutomationEngine;
}

export function seedAutomationBlueprints(
  repository: InMemoryAutomationRepository,
  organizationId: string,
): void {
  const now = new Date().toISOString();
  const seeds: AutomationDefinition[] = [
    {
      automationId: 'auto-seed-adziink-lead',
      organizationId,
      divisionScope: 'adziink',
      responsibleDivision: 'adziink',
      department: 'sales',
      name: 'High-Value Adziink Lead Follow-Up',
      description:
        'When a new lead exceeds AED 25,000, stage a CRM proposal, executive email draft, and discovery call slot for human approval.',
      ownerId: 'system-blueprint',
      ownerName: 'Tariq Al-Mansoori',
      createdBy: 'Phase 8.5 Blueprint Seed',
      state: 'PENDING_APPROVAL',
      trigger: {
        type: 'new_lead_created',
        description: 'Triggered when an inbound Adziink lead is logged.',
      },
      conditions: [
        { field: 'division', operator: 'equals', value: 'adziink' },
        { field: 'deal_value', operator: 'gte', value: 25000 },
      ],
      actions: [
        {
          actionId: 'act-1',
          type: 'create_internal_task_proposal',
          title: 'Propose account discovery task',
          targetProviderId: 'internal-tasks',
          requiresHumanApproval: true,
          payloadTemplate: { priority: 'high', department: 'sales' },
        },
        {
          actionId: 'act-2',
          type: 'prepare_email_draft',
          title: 'Prepare introductory email draft',
          targetProviderId: 'gmail',
          targetOperation: 'send_email',
          requiresHumanApproval: true,
          payloadTemplate: { subject: 'Adziink Growth Discovery Session' },
        },
        {
          actionId: 'act-3',
          type: 'prepare_calendar_event_draft',
          title: 'Draft discovery call invite',
          targetProviderId: 'google-calendar',
          targetOperation: 'create_calendar_event',
          requiresHumanApproval: true,
          payloadTemplate: { title: 'Adziink Scope Review', durationMinutes: 45 },
        },
      ],
      approvalRequirement: {
        required: true,
        requiredRoles: ['owner', 'ceo', 'department_lead'],
        allowAiSelfApproval: false,
        externalActionsRequirePerRunApproval: true,
      },
      approvalHistory: [
        {
          decision: 'submitted',
          actorId: 'system-blueprint',
          actorRole: 'owner',
          actorType: 'human',
          comment: 'Initial blueprint awaiting human review (DRY_RUN only).',
          decidedAt: now,
        },
      ],
      failurePolicy: { onFailure: 'halt_and_record', maxRetries: 0, notifyOwner: true },
      liveExecutionEnabled: false,
      autonomousExecutionEnabled: false,
      isSeedBlueprint: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      automationId: 'auto-seed-tamkin-onboarding',
      organizationId,
      divisionScope: 'tamkin_express',
      responsibleDivision: 'tamkin_express',
      department: 'operations',
      name: 'Tamkin Express Client Onboarding Pack',
      description:
        'When a UAE business setup workflow is approved, draft a WhatsApp welcome update and invoice draft pending finance approval.',
      ownerId: 'system-blueprint',
      ownerName: 'Omar Haddad',
      createdBy: 'Phase 8.5 Blueprint Seed',
      state: 'DRAFT',
      trigger: {
        type: 'workflow_approved',
        description: 'Triggered after a human approves a Tamkin Express onboarding workflow.',
      },
      conditions: [
        { field: 'division', operator: 'equals', value: 'tamkin_express' },
        { field: 'workflow_state', operator: 'equals', value: 'approved' },
      ],
      actions: [
        {
          actionId: 'act-1',
          type: 'prepare_whatsapp_draft',
          title: 'Prepare WhatsApp onboarding checklist',
          targetProviderId: 'whatsapp-business',
          targetOperation: 'send_whatsapp_message',
          requiresHumanApproval: true,
          payloadTemplate: { template: 'tamkin_onboarding_checklist_v1' },
        },
        {
          actionId: 'act-2',
          type: 'prepare_invoice_draft',
          title: 'Prepare setup fee invoice draft (AED)',
          targetProviderId: 'accounting-invoicing',
          targetOperation: 'generate_invoice_draft',
          requiresHumanApproval: true,
          payloadTemplate: { amountAed: 12500, description: 'UAE Business Setup Package' },
        },
      ],
      approvalRequirement: {
        required: true,
        requiredRoles: ['owner', 'ceo', 'department_lead'],
        allowAiSelfApproval: false,
        externalActionsRequirePerRunApproval: true,
      },
      approvalHistory: [],
      failurePolicy: { onFailure: 'halt_and_record', maxRetries: 0, notifyOwner: true },
      liveExecutionEnabled: false,
      autonomousExecutionEnabled: false,
      isSeedBlueprint: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      automationId: 'auto-seed-kpi-digest',
      organizationId,
      divisionScope: 'all',
      responsibleDivision: 'shared',
      department: 'finance',
      name: 'Weekly Executive KPI Threshold Alert',
      description:
        'Scheduled digest blueprint preparing an AI summary and signed webhook envelope draft when monthly revenue pace falls below target.',
      ownerId: 'system-blueprint',
      ownerName: 'Tariq Al-Mansoori',
      createdBy: 'Phase 8.5 Blueprint Seed',
      state: 'PAUSED',
      trigger: {
        type: 'scheduled',
        description: 'Weekly Monday 08:30 GST (metadata only — auto-execution disabled).',
        scheduleExpression: '30 8 * * 1',
      },
      conditions: [
        { field: 'kpi_threshold', operator: 'lt', value: 85 },
      ],
      actions: [
        {
          actionId: 'act-1',
          type: 'generate_ai_analysis',
          title: 'Stage AI executive variance brief',
          targetProviderId: 'internal-ai',
          requiresHumanApproval: true,
          payloadTemplate: { focus: 'revenue_pace_gap' },
        },
        {
          actionId: 'act-2',
          type: 'prepare_webhook_execution_request',
          title: 'Prepare signed webhook envelope (DRY_RUN)',
          targetProviderId: 'webhooks',
          targetOperation: 'trigger_approved_webhook',
          requiresHumanApproval: true,
          payloadTemplate: { eventType: 'kpi.threshold_breached' },
        },
      ],
      approvalRequirement: {
        required: true,
        requiredRoles: ['owner', 'ceo', 'department_lead'],
        allowAiSelfApproval: false,
        externalActionsRequirePerRunApproval: true,
      },
      approvalHistory: [],
      failurePolicy: { onFailure: 'halt_and_record', maxRetries: 0, notifyOwner: true },
      liveExecutionEnabled: false,
      autonomousExecutionEnabled: false,
      isSeedBlueprint: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const seed of seeds) {
    repository.save(seed);
  }
}

export function createAutomationSubsystem(deps: {
  readonly registry: IntegrationRegistry;
  readonly integrationExecution: IntegrationExecutionService;
  readonly seedOrganizationIds?: readonly string[];
}): AutomationSubsystem {
  const repository = new InMemoryAutomationRepository();
  const validator = new AutomationValidator(deps.registry);
  const scheduler = new InMemoryAutomationScheduler();
  const engine = new AutomationEngine({
    repository,
    validator,
    scheduler,
    integrationExecution: deps.integrationExecution,
  });

  for (const orgId of deps.seedOrganizationIds ?? ['org_ceo_os_dev', 'org-ceo-os-uae']) {
    seedAutomationBlueprints(repository, orgId);
  }
  return { repository, validator, scheduler, engine };
}
