import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  firebasePublicSummary,
  getFirebaseAuth,
  isFirebaseConfigured,
  missingFirebaseConfigKeys,
} from '../config/firebase';
import {
  createLocalDevSession,
  fetchLocalDevProfiles,
  fetchVerifiedIdentity,
  revokeLocalDevSession,
  type LocalDevProfile,
  type VerifiedIdentity,
} from '../services/api/authApi';
import {
  ApiClientError,
  registerAuthTokenProvider,
  registerUnauthorizedHandler,
} from '../services/api/client';
import { fetchBackendHealth } from '../services/api/healthApi';

export type AuthStatus =
  | 'loading'
  | 'unconfigured'
  | 'unauthenticated'
  | 'verifying'
  | 'authenticated'
  | 'claim_error';

interface AuthContextValue {
  status: AuthStatus;
  firebaseUser: User | null;
  verifiedIdentity: VerifiedIdentity | null;
  error: string | null;
  notice: string | null;
  isBusy: boolean;
  isFirebaseConfigured: boolean;
  missingConfigKeys: readonly string[];
  firebaseProjectId: string;
  localDevEnabled: boolean;
  localDevProfiles: readonly LocalDevProfile[];
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInLocalDev: (profileId: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshIdentity: () => Promise<void>;
  clearMessages: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    case 'auth/user-disabled':
      return 'This account has been disabled by an administrator.';
    case 'auth/network-request-failed':
      return 'Network error communicating with Firebase Authentication.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [verifiedIdentity, setVerifiedIdentity] = useState<VerifiedIdentity | null>(null);
  const [localDevEnabled, setLocalDevEnabled] = useState(false);
  const [localDevProfiles, setLocalDevProfiles] = useState<LocalDevProfile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Kept strictly in React memory (never persisted in localStorage/sessionStorage).
  const localDevTokenRef = useRef<string | null>(null);

  const verifyBackendSession = useCallback(async (user: User, forceRefresh = false) => {
    setStatus('verifying');
    setError(null);
    try {
      const token = await user.getIdToken(forceRefresh);
      const identity = await fetchVerifiedIdentity(token);
      setVerifiedIdentity(identity);
      setStatus('authenticated');
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        setVerifiedIdentity(null);
        const auth = getFirebaseAuth();
        if (auth) {
          await firebaseSignOut(auth).catch(() => undefined);
        }
        setFirebaseUser(null);
        setError(err.message);
        setStatus('unauthenticated');
        return;
      }

      setVerifiedIdentity(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to verify organization and role authorization with backend.',
      );
      setStatus('claim_error');
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      let cancelled = false;
      registerAuthTokenProvider(null);

      registerUnauthorizedHandler((_httpStatus, message) => {
        localDevTokenRef.current = null;
        registerAuthTokenProvider(null);
        setVerifiedIdentity(null);
        setError(message);
        setStatus('unauthenticated');
      });

      const discoverAuthMode = async () => {
        try {
          const health = await fetchBackendHealth();
          if (cancelled) return;
          if (health.capabilities.localDevAuthEnabled) {
            const profiles = await fetchLocalDevProfiles();
            if (cancelled) return;
            setLocalDevEnabled(true);
            setLocalDevProfiles(profiles);
            setStatus('unauthenticated');
            return;
          }
        } catch {
          // Fall through to fail-closed unconfigured state
        }
        if (!cancelled) {
          setLocalDevEnabled(false);
          setLocalDevProfiles([]);
          setStatus('unconfigured');
        }
      };

      void discoverAuthMode();

      return () => {
        cancelled = true;
        localDevTokenRef.current = null;
        registerAuthTokenProvider(null);
        registerUnauthorizedHandler(null);
      };
    }

    const auth = getFirebaseAuth();
    if (!auth) {
      setStatus('unconfigured');
      return;
    }

    registerUnauthorizedHandler((_httpStatus, message) => {
      setVerifiedIdentity(null);
      setError(message);
      setStatus('unauthenticated');
      void firebaseSignOut(auth).catch(() => undefined);
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        registerAuthTokenProvider(null);
        setFirebaseUser(null);
        setVerifiedIdentity(null);
        setStatus('unauthenticated');
        return;
      }

      setFirebaseUser(user);
      registerAuthTokenProvider(() => user.getIdToken());
      void verifyBackendSession(user, false);
    });

    return () => {
      unsubscribe();
      registerAuthTokenProvider(null);
      registerUnauthorizedHandler(null);
    };
  }, [verifyBackendSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Authentication is not configured.');
      setStatus('unconfigured');
      return;
    }
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setIsBusy(false);
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName?: string) => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Authentication is not configured.');
      setStatus('unconfigured');
      return;
    }
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (displayName?.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setIsBusy(false);
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setError('Firebase Authentication is not configured.');
      return;
    }
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice(`Password reset link sent to ${email.trim()}. Check your inbox.`);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setIsBusy(false);
    }
  }, []);

  const signInLocalDev = useCallback(async (profileId: string) => {
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const prevToken = localDevTokenRef.current;
      if (prevToken) {
        await revokeLocalDevSession(prevToken);
      }
      const session = await createLocalDevSession(profileId);
      const verified = await fetchVerifiedIdentity(session.token);
      localDevTokenRef.current = session.token;
      registerAuthTokenProvider(async () => localDevTokenRef.current);
      setVerifiedIdentity(verified);
      setStatus('authenticated');
      setNotice(`Signed in as ${verified.role} under ${verified.authMode}.`);
    } catch (err) {
      localDevTokenRef.current = null;
      registerAuthTokenProvider(null);
      setVerifiedIdentity(null);
      setError(err instanceof Error ? err.message : 'Local development sign-in failed.');
      setStatus(localDevEnabled ? 'unauthenticated' : 'unconfigured');
    } finally {
      setIsBusy(false);
    }
  }, [localDevEnabled]);

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const localToken = localDevTokenRef.current;
      localDevTokenRef.current = null;
      registerAuthTokenProvider(null);
      if (localToken) {
        await revokeLocalDevSession(localToken);
      }
      if (auth) {
        await firebaseSignOut(auth);
      }
      setFirebaseUser(null);
      setVerifiedIdentity(null);
      setStatus(isFirebaseConfigured || localDevEnabled ? 'unauthenticated' : 'unconfigured');
    } finally {
      setIsBusy(false);
    }
  }, [localDevEnabled]);

  const refreshIdentity = useCallback(async () => {
    if (firebaseUser) {
      setIsBusy(true);
      try {
        await verifyBackendSession(firebaseUser, true);
      } finally {
        setIsBusy(false);
      }
      return;
    }

    if (localDevTokenRef.current) {
      setIsBusy(true);
      try {
        const verified = await fetchVerifiedIdentity(localDevTokenRef.current);
        setVerifiedIdentity(verified);
        setStatus('authenticated');
      } catch (err) {
        localDevTokenRef.current = null;
        registerAuthTokenProvider(null);
        setVerifiedIdentity(null);
        setError(err instanceof Error ? err.message : 'Local session expired.');
        setStatus(localDevEnabled ? 'unauthenticated' : 'unconfigured');
      } finally {
        setIsBusy(false);
      }
    }
  }, [firebaseUser, localDevEnabled, verifyBackendSession]);

  const clearMessages = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      firebaseUser,
      verifiedIdentity,
      error,
      notice,
      isBusy,
      isFirebaseConfigured,
      missingConfigKeys: missingFirebaseConfigKeys,
      firebaseProjectId: firebasePublicSummary.projectId,
      localDevEnabled,
      localDevProfiles,
      signIn,
      signUp,
      sendPasswordReset,
      signInLocalDev,
      signOut,
      refreshIdentity,
      clearMessages,
    }),
    [
      status,
      firebaseUser,
      verifiedIdentity,
      error,
      notice,
      isBusy,
      localDevEnabled,
      localDevProfiles,
      signIn,
      signUp,
      sendPasswordReset,
      signInLocalDev,
      signOut,
      refreshIdentity,
      clearMessages,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
