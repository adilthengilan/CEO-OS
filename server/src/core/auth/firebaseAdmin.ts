import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type AppOptions,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { loadBackendConfig } from '../../config/env';
import { logger } from '../../utils/logger';

function buildServiceAccountCredential(env: NodeJS.ProcessEnv): ServiceAccount | null {
  const jsonRaw = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (jsonRaw) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonRaw) as Record<string, unknown>;
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
    const projectId =
      typeof parsed.project_id === 'string'
        ? parsed.project_id
        : typeof parsed.projectId === 'string'
          ? parsed.projectId
          : '';
    const clientEmail =
      typeof parsed.client_email === 'string'
        ? parsed.client_email
        : typeof parsed.clientEmail === 'string'
          ? parsed.clientEmail
          : '';
    const privateKeyRaw =
      typeof parsed.private_key === 'string'
        ? parsed.private_key
        : typeof parsed.privateKey === 'string'
          ? parsed.privateKey
          : '';

    if (!projectId || !clientEmail || !privateKeyRaw) {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT_JSON must contain project_id, client_email, and private_key.',
      );
    }

    return {
      projectId,
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    };
  }

  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = env.FIREBASE_PRIVATE_KEY?.trim();
  const config = loadBackendConfig(env);
  if (clientEmail && privateKey) {
    if (!config.firebaseProjectId) {
      throw new Error(
        'FIREBASE_PROJECT_ID must be set when using FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.',
      );
    }
    return {
      projectId: config.firebaseProjectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

export function getFirebaseAdminApp(env: NodeJS.ProcessEnv = process.env): App | null {
  const existing = getApps().find((app) => app.name === '[DEFAULT]');
  if (existing) {
    return existing;
  }

  const config = loadBackendConfig(env);
  if (!config.firebaseAuthConfigured) {
    return null;
  }

  const options: AppOptions = {};
  const serviceAccount = buildServiceAccountCredential(env);

  if (serviceAccount) {
    options.credential = cert(serviceAccount);
    options.projectId = serviceAccount.projectId;
  } else if (env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    options.credential = applicationDefault();
    if (config.firebaseProjectId) {
      options.projectId = config.firebaseProjectId;
    }
  } else {
    options.projectId = config.firebaseProjectId || 'ceo-os-adziink-dev';
  }

  const app = initializeApp(options);
  logger.info('firebase_admin.initialized', {
    projectId: options.projectId ?? config.firebaseProjectId,
    credentialMode: serviceAccount
      ? 'service_account_env'
      : env.GOOGLE_APPLICATION_CREDENTIALS?.trim()
        ? 'application_default'
        : config.firebaseAuthEmulatorHost
          ? 'auth_emulator'
          : 'project_id_token_verifier',
    checkRevoked: config.firebaseCheckRevoked,
  });

  return app;
}

export function getFirebaseAdminAuth(env: NodeJS.ProcessEnv = process.env): Auth | null {
  const app = getFirebaseAdminApp(env);
  if (!app) return null;
  return getAuth(app.name === '[DEFAULT]' ? getApp() : app);
}
