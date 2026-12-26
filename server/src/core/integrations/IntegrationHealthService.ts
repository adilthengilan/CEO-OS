import type { DivisionScope } from '../../types/api';
import type { IntegrationCredentialProvider } from './IntegrationCredentialProvider';
import type { IntegrationRegistry } from './IntegrationRegistry';
import type {
  IntegrationConnection,
  IntegrationHealthReport,
  IntegrationStatus,
} from './types';

/**
 * Tracks honest in-memory connection records and performs simulated health checks.
 * Never reports a provider as CONNECTED in Phase 8.5.
 */
export class IntegrationHealthService {
  private readonly connections = new Map<string, IntegrationConnection>();
  private readonly registry: IntegrationRegistry;
  private readonly credentialProvider: IntegrationCredentialProvider;

  constructor(
    registry: IntegrationRegistry,
    credentialProvider: IntegrationCredentialProvider,
  ) {
    this.registry = registry;
    this.credentialProvider = credentialProvider;
  }

  private connectionKey(
    organizationId: string,
    divisionScope: DivisionScope,
    providerId: string,
  ): string {
    return `${organizationId}::${divisionScope}::${providerId}`;
  }

  async getOrCreateConnection(
    organizationId: string,
    divisionScope: DivisionScope,
    providerId: string,
  ): Promise<IntegrationConnection> {
    const provider = this.registry.get(providerId);
    if (!provider) {
      throw new Error(`Unknown integration provider "${providerId}".`);
    }

    const key = this.connectionKey(organizationId, divisionScope, providerId);
    const existing = this.connections.get(key);
    if (existing) {
      return existing;
    }

    const hasCred = await this.credentialProvider.hasCredential(providerId, {
      organizationId,
      divisionScope,
    });
    const validation = provider.validateConfigRequirements([]);
    const status: IntegrationStatus = provider.metadata.defaultStatus;
    const healthStatus: IntegrationConnection['healthStatus'] =
      status === 'DISABLED'
        ? 'DISABLED'
        : status === 'CONFIGURATION_REQUIRED'
          ? 'CONFIGURATION_REQUIRED'
          : 'DISCONNECTED';

    const connection: IntegrationConnection = {
      connectionId: `iconn-${providerId}-${divisionScope}`,
      providerId,
      organizationId,
      divisionScope,
      status,
      authMethod: provider.metadata.authMethod,
      credentialStatus: hasCred ? 'REFERENCE_ONLY' : 'DISCONNECTED',
      configuredFields: [],
      missingRequirements: validation.missingRequirements,
      healthStatus,
      liveConnected: false,
      updatedAt: new Date().toISOString(),
    };

    this.connections.set(key, connection);
    return connection;
  }

  async runSimulatedHealthCheck(
    organizationId: string,
    divisionScope: DivisionScope,
    providerId: string,
  ): Promise<IntegrationHealthReport> {
    const provider = this.registry.get(providerId);
    if (!provider) {
      throw new Error(`Unknown integration provider "${providerId}".`);
    }
    const connection = await this.getOrCreateConnection(organizationId, divisionScope, providerId);
    const report = await provider.checkHealth({
      organizationId,
      divisionScope,
      connection,
    });

    const updated: IntegrationConnection = {
      ...connection,
      lastTestedAt: report.checkedAt,
      lastTestMode: 'SIMULATED',
      updatedAt: report.checkedAt,
    };
    this.connections.set(this.connectionKey(organizationId, divisionScope, providerId), updated);
    return report;
  }

  async getStatusSummary(
    organizationId: string,
    divisionScope: DivisionScope,
  ): Promise<{
    organizationId: string;
    divisionScope: DivisionScope;
    totalProviders: number;
    liveConnectedCount: 0;
    countsByStatus: Record<IntegrationStatus, number>;
    storageMode: 'IN_MEMORY_SANDBOX';
    externalExecutionEnabled: false;
    providers: IntegrationConnection[];
  }> {
    const providersList = this.registry.list(divisionScope);
    const countsByStatus: Record<IntegrationStatus, number> = {
      AVAILABLE: 0,
      NOT_CONNECTED: 0,
      CONNECTED: 0,
      CONFIGURATION_REQUIRED: 0,
      ERROR: 0,
      DISABLED: 0,
    };

    const connections: IntegrationConnection[] = [];
    for (const provider of providersList) {
      const conn = await this.getOrCreateConnection(
        organizationId,
        divisionScope,
        provider.metadata.providerId,
      );
      countsByStatus[conn.status] += 1;
      connections.push(conn);
    }

    return {
      organizationId,
      divisionScope,
      totalProviders: providersList.length,
      liveConnectedCount: 0,
      countsByStatus,
      storageMode: 'IN_MEMORY_SANDBOX',
      externalExecutionEnabled: false,
      providers: connections,
    };
  }
}
