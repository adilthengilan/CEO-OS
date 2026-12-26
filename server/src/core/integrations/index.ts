import { DisconnectedCredentialProvider } from './IntegrationCredentialProvider';
import { IntegrationExecutionService, type IntegrationEventRecorder } from './IntegrationExecutionService';
import { IntegrationHealthService } from './IntegrationHealthService';
import { IntegrationPermissionService } from './IntegrationPermissionService';
import { IntegrationRegistry } from './IntegrationRegistry';
import { createDefaultSandboxAdapters } from './SandboxAdapters';
import { HmacSha256WebhookVerifier, SimulatedWebhookProcessor } from './WebhookSecurity';

export * from './types';
export * from './IntegrationCredentialProvider';
export * from './IntegrationCatalog';
export * from './IntegrationRegistry';
export * from './SandboxAdapters';
export * from './IntegrationPermissionService';
export * from './IntegrationHealthService';
export * from './IntegrationExecutionService';
export * from './WebhookSecurity';

export interface IntegrationSubsystem {
  readonly registry: IntegrationRegistry;
  readonly credentialProvider: DisconnectedCredentialProvider;
  readonly permissions: IntegrationPermissionService;
  readonly healthService: IntegrationHealthService;
  readonly executionService: IntegrationExecutionService;
  readonly webhookVerifier: HmacSha256WebhookVerifier;
  readonly webhookProcessor: SimulatedWebhookProcessor;
}

export function createIntegrationSubsystem(options?: {
  onEvent?: IntegrationEventRecorder;
}): IntegrationSubsystem {
  const registry = new IntegrationRegistry();
  for (const adapter of createDefaultSandboxAdapters()) {
    registry.register(adapter);
  }
  const credentialProvider = new DisconnectedCredentialProvider();
  const permissions = new IntegrationPermissionService();
  const healthService = new IntegrationHealthService(registry, credentialProvider);
  const executionService = new IntegrationExecutionService({
    registry,
    permissions,
    onEvent: options?.onEvent,
  });
  const webhookVerifier = new HmacSha256WebhookVerifier();
  const webhookProcessor = new SimulatedWebhookProcessor({ verifier: webhookVerifier });

  return {
    registry,
    credentialProvider,
    permissions,
    healthService,
    executionService,
    webhookVerifier,
    webhookProcessor,
  };
}
