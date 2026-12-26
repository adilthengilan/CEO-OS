import crypto from 'node:crypto';
import type { DivisionScope } from '../../types/api';
import { INTEGRATION_CATALOG } from './IntegrationCatalog';
import type {
  IntegrationCapability,
  IntegrationCatalogEntry,
  IntegrationConfigValidationResult,
  IntegrationConnection,
  IntegrationExecutionRequest,
  IntegrationExecutionResult,
  IntegrationHealthReport,
  IntegrationOperation,
  IntegrationProvider,
} from './types';

function buildSimulatedResponse(
  providerId: string,
  operation: IntegrationOperation,
  sanitizedPayload: Readonly<Record<string, string | number | boolean>>,
  divisionScope: DivisionScope,
): Record<string, string | number | boolean | string[]> {
  const refId = `sim-${providerId}-${crypto.randomUUID().slice(0, 8)}`;

  switch (operation) {
    case 'send_email':
      return {
        status: 'SIMULATED',
        draftId: refId,
        recipientPreview: String(sanitizedPayload.to ?? 'recipient@example.com'),
        subjectPreview: String(sanitizedPayload.subject ?? 'Draft executive communication'),
        delivered: false,
        note: 'Email draft prepared in sandbox. No message was transmitted.',
      };
    case 'read_inbox':
      return {
        status: 'SIMULATED',
        mailboxScope: divisionScope,
        matchedThreadCount: 0,
        note: 'Inbox inspection simulated. No external mailbox was accessed.',
      };
    case 'send_whatsapp_message':
      return {
        status: 'SIMULATED',
        messageDraftId: refId,
        templateName: String(sanitizedPayload.template ?? 'client_status_update_v1'),
        delivered: false,
        note: 'WhatsApp template draft validated locally. No message sent.',
      };
    case 'create_calendar_event':
      return {
        status: 'SIMULATED',
        eventDraftId: refId,
        titlePreview: String(sanitizedPayload.title ?? 'Executive Review'),
        durationMinutes: Number(sanitizedPayload.durationMinutes ?? 45),
        calendarUpdated: false,
        note: 'Calendar invitation draft generated locally. No invite sent.',
      };
    case 'read_calendar_availability':
      return {
        status: 'SIMULATED',
        divisionScope,
        suggestedSlots: ['Tomorrow 10:00 GST', 'Tomorrow 14:30 GST'],
        externalCalendarRead: false,
        note: 'Availability slots synthesized in sandbox mode.',
      };
    case 'create_contact':
      return {
        status: 'SIMULATED',
        contactDraftId: refId,
        divisionScope,
        createdInExternalCrm: false,
        note: 'Contact payload validated locally. No CRM record created.',
      };
    case 'create_crm_lead':
      return {
        status: 'SIMULATED',
        leadDraftId: refId,
        divisionScope,
        pipeline: divisionScope === 'tamkin_express' ? 'UAE Business Setup' : 'Growth Retainers',
        createdInExternalCrm: false,
        note: 'CRM lead draft prepared in sandbox mode.',
      };
    case 'create_project_task':
      return {
        status: 'SIMULATED',
        externalTaskDraftId: refId,
        divisionScope,
        exported: false,
        note: 'Project task payload prepared locally. External board untouched.',
      };
    case 'generate_invoice_draft':
      return {
        status: 'SIMULATED',
        invoiceDraftNumber: `DRAFT-${refId.slice(-6).toUpperCase()}`,
        currency: 'AED',
        amountAedPreview: Number(sanitizedPayload.amountAed ?? 0),
        issuedToClient: false,
        note: 'Invoice draft simulated in AED. Zero ledger mutations executed.',
      };
    case 'generate_payment_link_draft':
      return {
        status: 'SIMULATED',
        paymentLinkDraftId: refId,
        currency: 'AED',
        amountAedPreview: Number(sanitizedPayload.amountAed ?? 0),
        liveUrlCreated: false,
        note: 'Payment link draft prepared in sandbox. No live charge link created.',
      };
    case 'create_signature_envelope':
      return {
        status: 'SIMULATED',
        envelopeDraftId: refId,
        documentTitle: String(sanitizedPayload.documentTitle ?? 'Service Agreement Draft'),
        dispatchedForSignature: false,
        note: 'E-signature envelope staged locally. No signatory notified.',
      };
    case 'upload_file_draft':
      return {
        status: 'SIMULATED',
        fileDraftId: refId,
        targetFolder: `${divisionScope}/drafts`,
        uploaded: false,
        note: 'File metadata staged locally. External storage untouched.',
      };
    case 'append_sheet_row':
      return {
        status: 'SIMULATED',
        rowDraftId: refId,
        sheetUpdated: false,
        note: 'Spreadsheet row validated in sandbox mode.',
      };
    case 'trigger_n8n_workflow':
      return {
        status: 'SIMULATED',
        workflowRequestId: refId,
        dispatched: false,
        note: 'n8n execution request simulated. External automation service disconnected.',
      };
    case 'trigger_approved_webhook':
      return {
        status: 'SIMULATED',
        webhookEnvelopeId: refId,
        signatureAlgorithm: 'HMAC-SHA256',
        httpSent: false,
        note: 'Outbound webhook envelope prepared in DRY_RUN. Zero HTTP calls executed.',
      };
  }
}

/**
 * Sandbox/mock IntegrationProvider adapter used across all catalog providers.
 * Guarantees zero real network traffic and zero external mutations.
 */
export class SandboxIntegrationAdapter implements IntegrationProvider {
  readonly metadata: IntegrationCatalogEntry;

  constructor(metadata: IntegrationCatalogEntry) {
    this.metadata = metadata;
  }

  getCapabilities(divisionScope: DivisionScope = 'all'): readonly IntegrationCapability[] {
    if (divisionScope === 'all') return this.metadata.capabilities;
    return this.metadata.capabilities.filter((cap) =>
      cap.supportedDivisions.includes(divisionScope),
    );
  }

  validateConfigRequirements(
    configuredFields: readonly string[] = [],
  ): IntegrationConfigValidationResult {
    const missing = this.metadata.configurationRequirements.filter(
      (req) => !configuredFields.includes(req),
    );
    return {
      validForSandbox: true,
      readyForLiveConnection: false,
      missingRequirements: missing,
      warnings: [
        'Live external connectivity is intentionally disabled in Phase 8.5.',
        'All operations execute strictly in SIMULATED / DRY_RUN mode.',
      ],
    };
  }

  async checkHealth(params: {
    organizationId: string;
    divisionScope: DivisionScope;
    connection: IntegrationConnection;
  }): Promise<IntegrationHealthReport> {
    const isDisabled = params.connection.status === 'DISABLED';
    const needsConfig = params.connection.status === 'CONFIGURATION_REQUIRED';

    return {
      providerId: this.metadata.providerId,
      organizationId: params.organizationId,
      divisionScope: params.divisionScope,
      connectionStatus: params.connection.status,
      healthStatus: isDisabled
        ? 'DISABLED'
        : needsConfig
          ? 'CONFIGURATION_REQUIRED'
          : 'HEALTHY_SANDBOX',
      mode: 'SIMULATED',
      liveApiReachable: false,
      credentialConnected: false,
      checkedAt: new Date().toISOString(),
      latencyMs: 0,
      summary: isDisabled
        ? `${this.metadata.name} adapter is disabled. Simulated test confirms zero outbound traffic.`
        : `${this.metadata.name} sandbox contract verified locally (SIMULATED). Live account status: ${params.connection.status}.`,
      missingRequirements: params.connection.missingRequirements,
    };
  }

  async executeDryRun(
    request: IntegrationExecutionRequest,
    sanitizedPayload: Readonly<Record<string, string | number | boolean>>,
  ): Promise<IntegrationExecutionResult> {
    const supported = this.metadata.capabilities.some((c) => c.operation === request.operation);
    if (!supported) {
      throw new Error(
        `Provider "${this.metadata.providerId}" does not support operation "${request.operation}".`,
      );
    }

    const simulatedResponse = buildSimulatedResponse(
      this.metadata.providerId,
      request.operation,
      sanitizedPayload,
      request.divisionScope,
    );

    return {
      executionId: `iexec-${crypto.randomUUID()}`,
      requestId: request.requestId,
      providerId: this.metadata.providerId,
      operation: request.operation,
      organizationId: request.organizationId,
      divisionScope: request.divisionScope,
      executionMode: 'DRY_RUN',
      simulationStatus: 'SIMULATED',
      approvalStatus: request.approvedByHuman ? 'APPROVED_BY_HUMAN' : 'APPROVAL_REQUIRED',
      realNetworkCallExecuted: false,
      externalMutationPerformed: false,
      sanitizedPayload,
      simulatedResponse,
      summary: `SIMULATED DRY_RUN completed for ${this.metadata.name} (${request.operation}). No real external action was executed.`,
      executedAt: new Date().toISOString(),
      idempotencyKey: request.idempotencyKey,
    };
  }
}

export function createDefaultSandboxAdapters(): readonly IntegrationProvider[] {
  return INTEGRATION_CATALOG.map((entry) => new SandboxIntegrationAdapter(entry));
}
