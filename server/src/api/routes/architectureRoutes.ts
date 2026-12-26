import { Router, type NextFunction, type Request, type Response } from 'express';
import { loadBackendConfig } from '../../config/env';
import { AGENT_REGISTRY_SPECS } from '../../core/agents/agentRegistrySpec';
import { assertPermission } from '../../core/permissions/rbacPolicy';
import { INTEGRATION_CONNECTOR_CONTRACTS } from '../../integrations/connectorContracts';

export const architectureRouter = Router();

architectureRouter.get('/architecture/readiness', (req: Request, res: Response, next: NextFunction) => {
  try {
    assertPermission(req.authContext!, 'workspace:read');
    const config = loadBackendConfig();
    res.status(200).json({
      phase: 8.5,
      organizationId: req.authContext!.organizationId,
      modules: [
        {
          id: 'ai-orchestration',
          name: 'AI CEO Orchestration & Rate-Limit Service',
          layer: 'Node.js Backend',
          status: config.aiOrchestrationKeyPresent ? 'configured' : 'not_configured',
          detail:
            'Intelligent RPM/TPM budgeting, Retry-After aware backoff, cooldown tracking, shared-context optimization, and bounded in-memory jobs are active. Autonomous execution and fallback remain disabled.',
        },
        {
          id: 'audit-governance',
          name: 'Audit Trail & Governance System',
          layer: 'Observability & Compliance',
          status: 'in_memory_append_only',
          detail:
            'Append-only in-memory audit repository with SHA-256 record integrity, metadata/secret redaction, and owner/CEO RBAC isolation.',
        },
        {
          id: 'cloud-persistence',
          name: 'Cloud Persistence Adapter',
          layer: 'Database',
          status: 'deferred_local_mode',
          detail:
            'Firestore persistence is deferred; rules remain deny-all and company data remains in the in-memory repository.',
        },
        {
          id: 'identity-provider',
          name: 'Authentication & Role Enforcement',
          layer: 'Identity',
          status: config.firebaseAuthConfigured
            ? 'firebase_auth_active'
            : config.localAuthEnabled
              ? 'local_development_auth_active'
              : 'not_configured',
          detail: config.firebaseAuthConfigured
            ? 'Verified Firebase ID tokens and custom claims (organizationId, role, allowedDivisions, accountStatus) are enforced fail-closed on protected APIs.'
            : config.localAuthEnabled
              ? 'Opt-in LOCAL_DEVELOPMENT_AUTH is active in local development. Firebase Authentication remains disconnected.'
              : 'Protected APIs fail closed until Firebase Authentication or explicit LOCAL_AUTH_ENABLED=true (development only) is configured.',
        },
        {
          id: 'external-connectors',
          name: 'Integration & Automation Framework',
          layer: 'Integrations & Automation',
          status: 'sandbox_dry_run_only',
          detail:
            'Modular provider catalog, disconnected credential abstraction, webhook signature/replay verification, and approval-gated automation engine active in SIMULATED/DRY_RUN mode. Zero live external calls occur.',
        },
      ],
      agentSpecsCount: AGENT_REGISTRY_SPECS.length,
      connectorContractsCount: INTEGRATION_CONNECTOR_CONTRACTS.length,
    });
  } catch (error) {
    next(error);
  }
});
