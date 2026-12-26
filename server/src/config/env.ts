import dotenv from 'dotenv';

dotenv.config();

export interface BackendEnvConfig {
  readonly port: number;
  readonly standalonePort: number;
  readonly nodeEnv: 'development' | 'production' | 'test';
  readonly isProduction: boolean;
  readonly serviceName: string;
  readonly phase: string;
  readonly organizationId: string;
  readonly allowedOrigins: readonly string[];
  /** Boolean readiness flag only — secret value is never exposed or logged. */
  readonly aiOrchestrationKeyPresent: boolean;
  readonly firebaseProjectId: string;
  readonly firebaseAuthConfigured: boolean;
  readonly firebaseHasAdminCredentials: boolean;
  readonly firebaseCheckRevoked: boolean;
  readonly firebaseAuthEmulatorHost?: string;
  readonly localAuthEnabled: boolean;
  readonly localDevAllowedHosts: readonly string[];
}

const LOCAL_LOOPBACK_HOSTS = new Set<string>(['localhost', '127.0.0.1', '::1', '[::1]']);
const AI_STUDIO_DEV_HOST_PATTERN = /^ais-dev-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i;
const DISALLOWED_DEPLOY_MARKERS = [
  'VERCEL_ENV',
  'RAILWAY_ENVIRONMENT',
  'FLY_APP_NAME',
  'HEROKU_APP_NAME',
  'RENDER',
  'CLOUD_RUN_JOB',
  'KUBERNETES_SERVICE_HOST',
  'ECS_CONTAINER_METADATA_URI',
] as const;
const ENV_OVERRIDE_KEYS = ['APP_ENV', 'DEPLOYMENT_ENV', 'ENVIRONMENT'] as const;

function parsePort(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : fallback;
}

function parseAllowedOrigins(raw: string | undefined): readonly string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');
}

function parseNodeEnv(raw: string | undefined): 'development' | 'production' | 'test' {
  if (raw === 'production' || raw === 'test') return raw;
  return 'development';
}

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  return raw.trim().toLowerCase() === 'true';
}

export function isVerifiedLocalHost(hostname: string, extraAllowedHosts: readonly string[] = []): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
  if (!clean || clean.startsWith('ais-pre-')) {
    return false;
  }
  if (LOCAL_LOOPBACK_HOSTS.has(clean)) {
    return true;
  }
  return extraAllowedHosts.some((allowed) => allowed.toLowerCase() === clean);
}

/**
 * Validates that opt-in local development authentication can NEVER be activated
 * in production, staging, test, or shared deployment environments.
 * Rejects server startup immediately if misconfigured.
 */
export function assertSafeLocalAuthEnvironment(env: NodeJS.ProcessEnv = process.env): {
  localAuthEnabled: boolean;
  localDevAllowedHosts: readonly string[];
} {
  const requested = parseBoolean(env.LOCAL_AUTH_ENABLED, false);
  if (!requested) {
    return { localAuthEnabled: false, localDevAllowedHosts: [] };
  }

  const rawNodeEnv = env.NODE_ENV?.trim();
  if (rawNodeEnv !== 'development') {
    throw new Error(
      `Security policy violation: LOCAL_AUTH_ENABLED=true requires NODE_ENV=development (received "${rawNodeEnv ?? 'unset'}").`,
    );
  }

  for (const key of ENV_OVERRIDE_KEYS) {
    const val = env[key]?.trim().toLowerCase();
    if (val && val !== 'development' && val !== 'local') {
      throw new Error(
        `Security policy violation: LOCAL_AUTH_ENABLED=true is forbidden when ${key}=${env[key]}.`,
      );
    }
  }

  for (const marker of DISALLOWED_DEPLOY_MARKERS) {
    if (env[marker]?.trim()) {
      throw new Error(
        `Security policy violation: LOCAL_AUTH_ENABLED=true is forbidden in hosted/shared deployment environments (${marker} is set).`,
      );
    }
  }

  const allowedHosts: string[] = [];
  const rawAppUrl = env.APP_URL?.trim();
  if (rawAppUrl) {
    let parsed: URL;
    try {
      parsed = new URL(rawAppUrl);
    } catch {
      throw new Error(
        'Security policy violation: LOCAL_AUTH_ENABLED=true rejected because APP_URL is invalid.',
      );
    }
    const host = parsed.hostname.toLowerCase();
    if (host.startsWith('ais-pre-')) {
      throw new Error(
        'Security policy violation: LOCAL_AUTH_ENABLED=true is forbidden on shared preview deployments.',
      );
    }
    if (!LOCAL_LOOPBACK_HOSTS.has(host) && !AI_STUDIO_DEV_HOST_PATTERN.test(host)) {
      throw new Error(
        `Security policy violation: LOCAL_AUTH_ENABLED=true is forbidden for non-local host "${host}".`,
      );
    }
    if (AI_STUDIO_DEV_HOST_PATTERN.test(host)) {
      allowedHosts.push(host);
    }
  }

  if (env.K_SERVICE?.trim()) {
    const hasVerifiedDevHost = allowedHosts.some((host) => AI_STUDIO_DEV_HOST_PATTERN.test(host));
    if (!hasVerifiedDevHost) {
      throw new Error(
        'Security policy violation: LOCAL_AUTH_ENABLED=true is forbidden in non-local Cloud Run deployments.',
      );
    }
  }

  return {
    localAuthEnabled: true,
    localDevAllowedHosts: allowedHosts,
  };
}

export function resolveFirebaseProjectId(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.FIREBASE_PROJECT_ID?.trim() || env.GOOGLE_CLOUD_PROJECT?.trim() || '';
  if (explicit) return explicit;

  const serviceAccountRaw = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountRaw) {
    try {
      const parsed = JSON.parse(serviceAccountRaw) as { project_id?: unknown };
      if (typeof parsed.project_id === 'string' && parsed.project_id.trim()) {
        return parsed.project_id.trim();
      }
    } catch {
      // Invalid JSON is handled strictly during Admin initialization.
    }
  }
  return '';
}

export function loadBackendConfig(env: NodeJS.ProcessEnv = process.env): BackendEnvConfig {
  const nodeEnv = parseNodeEnv(env.NODE_ENV);
  const { localAuthEnabled, localDevAllowedHosts } = assertSafeLocalAuthEnvironment(env);
  const firebaseProjectId = resolveFirebaseProjectId(env);
  const firebaseAuthEmulatorHost = env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || undefined;
  const hasExplicitCreds = Boolean(
    env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      (env.FIREBASE_CLIENT_EMAIL?.trim() && env.FIREBASE_PRIVATE_KEY?.trim()) ||
      env.GOOGLE_APPLICATION_CREDENTIALS?.trim(),
  );
  const firebaseAuthConfigured = Boolean(firebaseProjectId || firebaseAuthEmulatorHost);
  const firebaseCheckRevoked = parseBoolean(env.FIREBASE_CHECK_REVOKED, hasExplicitCreds);
  const defaultOrganizationId = localAuthEnabled ? 'org_ceo_os_dev' : 'org-ceo-os-uae';

  return {
    port: parsePort(env.PORT, 3000),
    standalonePort: parsePort(env.API_PORT, 3001),
    nodeEnv,
    isProduction: nodeEnv === 'production',
    serviceName: 'ceo-os-backend',
    phase: 'phase-8.6-release-readiness',
    organizationId: (env.ORGANIZATION_ID || defaultOrganizationId).trim(),
    allowedOrigins: parseAllowedOrigins(env.ALLOWED_ORIGINS),
    aiOrchestrationKeyPresent: Boolean(env.GROQ_API_KEY?.trim()),
    firebaseProjectId,
    firebaseAuthConfigured,
    firebaseHasAdminCredentials: hasExplicitCreds,
    firebaseCheckRevoked,
    firebaseAuthEmulatorHost,
    localAuthEnabled,
    localDevAllowedHosts,
  };
}

export const backendConfig: BackendEnvConfig = loadBackendConfig();
