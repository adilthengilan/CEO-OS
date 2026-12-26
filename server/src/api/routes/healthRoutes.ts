import { Router, type Request, type Response } from 'express';
import { loadBackendConfig } from '../../config/env';
import type { BackendHealthPayload } from '../../types/api';

export const healthRouter = Router();

healthRouter.get('/health', (_req: Request, res: Response) => {
  const config = loadBackendConfig();
  const payload: BackendHealthPayload = {
    status: 'ok',
    service: config.serviceName,
    phase: config.phase,
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
    organizationId: config.organizationId,
    capabilities: {
      aiOrchestrationKeyPresent: config.aiOrchestrationKeyPresent,
      autonomousExecutionEnabled: false,
      firestoreConfigured: false,
      authProviderConfigured: config.firebaseAuthConfigured,
      firebaseProjectIdConfigured: Boolean(config.firebaseProjectId),
      localDevAuthEnabled: config.localAuthEnabled,
      authModeLabel: config.firebaseAuthConfigured
        ? 'FIREBASE_AUTH'
        : config.localAuthEnabled
          ? 'LOCAL_DEVELOPMENT_AUTH'
          : 'UNCONFIGURED',
      persistenceMode: 'browser-local-seed',
    },
  };

  res.status(200).json(payload);
});
