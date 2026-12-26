import type { DivisionId, DivisionScope } from '../../types/domain';
import { ApiClientError, apiRequest } from './client';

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

export interface IntegrationCapabilityItem {
  id: string;
  name: string;
  description: string;
  operation: string;
  direction: 'read' | 'write' | 'bidirectional';
  riskLevel: 'low' | 'medium' | 'high';
  approvalRequired: boolean;
  simulatedOnly: true;
  supportedDivisions: DivisionId[];
  requiredScopes: string[];
}

export interface IntegrationConnectionItem {
  connectionId: string;
  providerId: string;
  organizationId: string;
  divisionScope: DivisionScope;
  status: IntegrationStatus;
  authMethod: string;
  credentialStatus: 'DISCONNECTED' | 'REFERENCE_ONLY' | 'MISSING';
  missingRequirements: string[];
  healthStatus: string;
  lastTestedAt?: string;
  lastTestMode?: 'SIMULATED' | 'DRY_RUN';
  liveConnected: false;
  updatedAt: string;
}

export interface IntegrationProviderItem {
  providerId: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  vendorExamples?: string[];
  authMethod: string;
  defaultStatus: IntegrationStatus;
  supportedDivisions: DivisionId[];
  configurationRequirements: string[];
  capabilities: IntegrationCapabilityItem[];
  liveApiImplemented: false;
  externalExecutionEnabled: false;
  sandboxAdapterAvailable: true;
  connection: IntegrationConnectionItem;
  credentialRequirements: {
    storageBoundary: string;
    frontendExposureAllowed: false;
    viteEnvAllowed: false;
    connected: false;
    supportsOAuth2: boolean;
    supportsApiKey: boolean;
    supportsTokenRefresh: boolean;
  };
}

export interface IntegrationStatusSummary {
  organizationId: string;
  divisionScope: DivisionScope;
  totalProviders: number;
  liveConnectedCount: 0;
  countsByStatus: Record<IntegrationStatus, number>;
  storageMode: 'IN_MEMORY_SANDBOX';
  externalExecutionEnabled: false;
}

export interface IntegrationHealthReport {
  providerId: string;
  connectionStatus: IntegrationStatus;
  healthStatus: string;
  mode: 'SIMULATED';
  liveApiReachable: false;
  credentialConnected: false;
  checkedAt: string;
  latencyMs: number;
  summary: string;
  missingRequirements: string[];
}

function throwIfFailed(
  ok: boolean,
  status: number,
  data: { error?: { message?: string; code?: string; requestId?: string }; message?: string },
  fallback: string,
) {
  if (!ok) {
    throw new ApiClientError(
      data?.error?.message ?? data?.message ?? fallback,
      status,
      data?.error?.code ?? 'integration_api_error',
      data?.error?.requestId,
    );
  }
}

export async function fetchIntegrations(params?: {
  divisionScope?: DivisionScope;
  category?: IntegrationCategory;
}): Promise<IntegrationProviderItem[]> {
  const qs = new URLSearchParams();
  if (params?.divisionScope) qs.set('divisionScope', params.divisionScope);
  if (params?.category) qs.set('category', params.category);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const { ok, status, data } = await apiRequest<{
    data: IntegrationProviderItem[];
    error?: { message?: string; code?: string; requestId?: string };
    message?: string;
  }>(`/api/integrations${query}`);
  throwIfFailed(ok, status, data, 'Failed to load integration catalog.');
  return data.data ?? [];
}

export async function fetchIntegrationStatus(
  divisionScope?: DivisionScope,
): Promise<IntegrationStatusSummary> {
  const query = divisionScope ? `?divisionScope=${encodeURIComponent(divisionScope)}` : '';
  const { ok, status, data } = await apiRequest<
    IntegrationStatusSummary & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >(`/api/integrations/status${query}`);
  throwIfFailed(ok, status, data, 'Failed to load integration status summary.');
  return data;
}

export async function testIntegrationConnection(
  providerId: string,
  divisionScope: DivisionScope,
): Promise<IntegrationHealthReport> {
  const { ok, status, data } = await apiRequest<
    IntegrationHealthReport & {
      error?: { message?: string; code?: string; requestId?: string };
      message?: string;
    }
  >(`/api/integrations/${encodeURIComponent(providerId)}/test`, {
    method: 'POST',
    body: JSON.stringify({ divisionScope }),
  });
  throwIfFailed(ok, status, data, 'Simulated connection test failed.');
  return data;
}
