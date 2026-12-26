export type IntegrationId =
  | 'cloud-persistence'
  | 'identity-provider'
  | 'crm-sync'
  | 'accounting-ledger'
  | 'ad-platforms'
  | 'client-messaging';

export interface IntegrationConnectorContract {
  readonly id: IntegrationId;
  readonly name: string;
  readonly enabled: false;
  readonly direction: 'read_only' | 'approval_gated_write';
  readonly requiredApprovalCategory?: string;
  readonly description: string;
}

/**
 * Typed integration boundaries reserved for Phase 3+ backend connectors.
 * No live external connections or outbound writes exist in Phase 2.
 */
export const INTEGRATION_CONNECTOR_CONTRACTS: readonly IntegrationConnectorContract[] = [
  {
    id: 'cloud-persistence',
    name: 'Cloud Persistence Adapter',
    enabled: false,
    direction: 'approval_gated_write',
    description:
      'Replaceable repository adapter for tenant-isolated company records and immutable audit logs.',
  },
  {
    id: 'identity-provider',
    name: 'Identity & Token Verification',
    enabled: false,
    direction: 'read_only',
    description:
      'Server-side verification of signed user tokens mapped to organization, division, and role claims.',
  },
  {
    id: 'crm-sync',
    name: 'CRM Lead & Deal Sync',
    enabled: false,
    direction: 'read_only',
    description: 'Read-only pipeline ingestion for Adziink and Tamkin Express opportunities.',
  },
  {
    id: 'accounting-ledger',
    name: 'Accounting & Invoice Ledger',
    enabled: false,
    direction: 'approval_gated_write',
    requiredApprovalCategory: 'financial_adjustment',
    description:
      'Segregated financial connector requiring explicit finance/owner approval for any mutation.',
  },
  {
    id: 'ad-platforms',
    name: 'Marketing & Ad Spend Connectors',
    enabled: false,
    direction: 'approval_gated_write',
    requiredApprovalCategory: 'ad_spend_change',
    description: 'Read campaign metrics safely; budget changes remain approval-gated.',
  },
  {
    id: 'client-messaging',
    name: 'External Messaging Gateway',
    enabled: false,
    direction: 'approval_gated_write',
    requiredApprovalCategory: 'external_message',
    description: 'Outbound client email/WhatsApp dispatch locked behind explicit human approval.',
  },
];
