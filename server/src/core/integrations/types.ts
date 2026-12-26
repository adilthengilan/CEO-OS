import type { DivisionId, DivisionScope } from '../../types/api';

export type IntegrationCategory =
  | 'communication'
  | 'productivity'
  | 'business_operations'
  | 'automation';

export type IntegrationStatus =
  | 'AVAILABLE'
  | 'NOT_CONNECTED'
  | 'CONNECTED'
  | 'CONFIGURATION_REQUIRED'
  | 'ERROR'
  | 'DISABLED';

export type IntegrationAuthMethod = 'oauth2' | 'api_key' | 'webhook_hmac' | 'none';

export type IntegrationOperation =
  | 'send_email'
  | 'read_inbox'
  | 'send_whatsapp_message'
  | 'create_calendar_event'
  | 'read_calendar_availability'
  | 'upload_file_draft'
  | 'append_sheet_row'
  | 'create_contact'
  | 'create_crm_lead'
  | 'create_project_task'
  | 'generate_invoice_draft'
  | 'generate_payment_link_draft'
  | 'create_signature_envelope'
  | 'trigger_n8n_workflow'
  | 'trigger_approved_webhook';

export type IntegrationRiskLevel = 'low' | 'medium' | 'high';

export interface IntegrationCapability {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly operation: IntegrationOperation;
  readonly direction: 'read' | 'write' | 'bidirectional';
  readonly riskLevel: IntegrationRiskLevel;
  readonly approvalRequired: boolean;
  readonly simulatedOnly: true;
  readonly supportedDivisions: readonly DivisionId[];
  readonly requiredScopes: readonly string[];
}

export interface IntegrationCatalogEntry {
  readonly providerId: string;
  readonly name: string;
  readonly category: IntegrationCategory;
  readonly description: string;
  readonly vendorExamples?: readonly string[];
  readonly authMethod: IntegrationAuthMethod;
  readonly defaultStatus: Exclude<IntegrationStatus, 'CONNECTED'>;
  readonly supportedDivisions: readonly DivisionId[];
  readonly configurationRequirements: readonly string[];
  readonly capabilities: readonly IntegrationCapability[];
  readonly liveApiImplemented: false;
  readonly externalExecutionEnabled: false;
  readonly sandboxAdapterAvailable: true;
}

export interface IntegrationConnection {
  readonly connectionId: string;
  readonly providerId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly status: IntegrationStatus;
  readonly authMethod: IntegrationAuthMethod;
  /** Opaque reference only — never holds raw tokens, API keys, or secrets. */
  readonly credentialRefId?: string;
  readonly credentialStatus: 'DISCONNECTED' | 'REFERENCE_ONLY' | 'MISSING';
  readonly configuredFields: readonly string[];
  readonly missingRequirements: readonly string[];
  readonly healthStatus: 'HEALTHY_SANDBOX' | 'DISCONNECTED' | 'CONFIGURATION_REQUIRED' | 'ERROR' | 'DISABLED';
  readonly lastTestedAt?: string;
  readonly lastTestMode?: 'SIMULATED' | 'DRY_RUN';
  readonly liveConnected: false;
  readonly updatedAt: string;
}

export interface IntegrationEvent {
  readonly eventId: string;
  readonly providerId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly eventType: string;
  readonly operation?: IntegrationOperation;
  readonly outcome: 'SIMULATED' | 'DRY_RUN' | 'DENIED' | 'FAILED';
  readonly timestamp: string;
  readonly requestId: string;
  readonly idempotencyKey?: string;
  readonly sanitizedSummary: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface IntegrationHealthReport {
  readonly providerId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly connectionStatus: IntegrationStatus;
  readonly healthStatus: 'HEALTHY_SANDBOX' | 'DISCONNECTED' | 'CONFIGURATION_REQUIRED' | 'ERROR' | 'DISABLED';
  readonly mode: 'SIMULATED';
  readonly liveApiReachable: false;
  readonly credentialConnected: false;
  readonly checkedAt: string;
  readonly latencyMs: number;
  readonly summary: string;
  readonly missingRequirements: readonly string[];
}

export interface IntegrationExecutionRequest {
  readonly requestId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly providerId: string;
  readonly operation: IntegrationOperation;
  readonly actorId: string;
  readonly actorRole: string;
  readonly approvalId?: string;
  readonly approvedByHuman: boolean;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly dryRun: true;
  readonly idempotencyKey?: string;
}

export interface IntegrationExecutionResult {
  readonly executionId: string;
  readonly requestId: string;
  readonly providerId: string;
  readonly operation: IntegrationOperation;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly executionMode: 'DRY_RUN';
  readonly simulationStatus: 'SIMULATED';
  readonly approvalStatus: 'APPROVED_BY_HUMAN' | 'APPROVAL_REQUIRED';
  readonly realNetworkCallExecuted: false;
  readonly externalMutationPerformed: false;
  readonly sanitizedPayload: Readonly<Record<string, string | number | boolean>>;
  readonly simulatedResponse: Readonly<Record<string, string | number | boolean | string[]>>;
  readonly summary: string;
  readonly executedAt: string;
  readonly idempotencyKey?: string;
}

export interface IntegrationConfigValidationResult {
  readonly validForSandbox: boolean;
  readonly readyForLiveConnection: false;
  readonly missingRequirements: readonly string[];
  readonly warnings: readonly string[];
}

export interface IntegrationProvider {
  readonly metadata: IntegrationCatalogEntry;
  getCapabilities(divisionScope?: DivisionScope): readonly IntegrationCapability[];
  validateConfigRequirements(
    configuredFields?: readonly string[],
  ): IntegrationConfigValidationResult;
  checkHealth(params: {
    organizationId: string;
    divisionScope: DivisionScope;
    connection: IntegrationConnection;
  }): Promise<IntegrationHealthReport>;
  executeDryRun(
    request: IntegrationExecutionRequest,
    sanitizedPayload: Readonly<Record<string, string | number | boolean>>,
  ): Promise<IntegrationExecutionResult>;
}
