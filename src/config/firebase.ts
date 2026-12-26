import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, setPersistence, type Auth } from 'firebase/auth';

const rawConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY ?? '').trim(),
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim(),
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim(),
  appId: (import.meta.env.VITE_FIREBASE_APP_ID ?? '').trim(),
};

const REQUIRED_FIELDS: readonly (keyof typeof rawConfig)[] = [
  'apiKey',
  'authDomain',
  'projectId',
  'appId',
];

const ENV_KEY_NAMES: Record<keyof typeof rawConfig, string> = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
};

export const missingFirebaseConfigKeys: string[] = REQUIRED_FIELDS.filter(
  (field) => !rawConfig[field],
).map((field) => ENV_KEY_NAMES[field]);

export const isFirebaseConfigured = missingFirebaseConfigKeys.length === 0;

export const firebasePublicSummary = {
  configured: isFirebaseConfigured,
  projectId: rawConfig.projectId || 'ceo-os-adziink-dev',
  authDomain: rawConfig.authDomain || 'Not set',
} as const;

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let persistenceInitialized = false;

export function getFirebaseAuth(): Auth | null {
  if (!isFirebaseConfigured) {
    return null;
  }

  if (!cachedApp) {
    cachedApp =
      getApps().length > 0
        ? getApp()
        : initializeApp({
            apiKey: rawConfig.apiKey,
            authDomain: rawConfig.authDomain,
            projectId: rawConfig.projectId,
            ...(rawConfig.storageBucket ? { storageBucket: rawConfig.storageBucket } : {}),
            ...(rawConfig.messagingSenderId
              ? { messagingSenderId: rawConfig.messagingSenderId }
              : {}),
            appId: rawConfig.appId,
          });
  }

  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }

  if (!persistenceInitialized) {
    persistenceInitialized = true;
    void setPersistence(cachedAuth, browserLocalPersistence).catch(() => {
      // Persistence may fall back to memory in strict sandboxed contexts.
    });
  }

  return cachedAuth;
}
