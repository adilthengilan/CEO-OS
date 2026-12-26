import type { DivisionId, UserRole } from '../../types/domain';
import { apiRequest, ApiClientError, type ApiErrorEnvelope } from './client';

export interface VerifiedIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string;
  organizationId: string;
  role: UserRole;
  allowedDivisions: DivisionId[];
  accountStatus: 'active' | 'suspended' | 'disabled' | 'pending';
  authMode: string;
  sessionLabel?: string;
  permissions: string[];
}

export interface LocalDevProfile {
  profileId: string;
  label: string;
  description: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  organizationId: string;
  allowedDivisions: DivisionId[];
  accountStatus: 'active';
  sessionLabel: 'LOCAL_DEVELOPMENT_AUTH';
  permissions: string[];
}

interface AuthMeResponse {
  status: 'ok';
  user: VerifiedIdentity;
}

interface LocalDevProfilesResponse {
  status: 'ok';
  authMode: 'LOCAL_DEVELOPMENT_AUTH';
  organizationId: string;
  profiles: LocalDevProfile[];
}

interface LocalDevSessionResponse {
  status: 'ok';
  authMode: 'LOCAL_DEVELOPMENT_AUTH';
  token: string;
  expiresAt: string;
  user: VerifiedIdentity;
}

export async function fetchVerifiedIdentity(explicitIdToken?: string): Promise<VerifiedIdentity> {
  const headers: HeadersInit | undefined = explicitIdToken
    ? { Authorization: `Bearer ${explicitIdToken}` }
    : undefined;

  const res = await apiRequest<AuthMeResponse>('/api/auth/me', { headers });
  if (!res.ok) {
    const env = res.data as ApiErrorEnvelope | undefined;
    throw new ApiClientError(
      env?.error?.message ?? env?.message ?? `Authentication verification failed (HTTP ${res.status}).`,
      res.status,
      env?.error?.code ?? 'auth_error',
      env?.error?.requestId,
    );
  }
  return res.data.user;
}

export async function fetchLocalDevProfiles(): Promise<LocalDevProfile[]> {
  const res = await apiRequest<LocalDevProfilesResponse>('/api/auth/local/profiles');
  if (!res.ok) {
    const env = res.data as ApiErrorEnvelope | undefined;
    throw new ApiClientError(
      env?.error?.message ?? env?.message ?? `Unable to load local development profiles (HTTP ${res.status}).`,
      res.status,
      env?.error?.code ?? 'local_auth_unavailable',
      env?.error?.requestId,
    );
  }
  return res.data.profiles ?? [];
}

export async function createLocalDevSession(profileId: string): Promise<LocalDevSessionResponse> {
  // Strictly send profileId only — role, organizationId, and divisions come exclusively from the server.
  const res = await apiRequest<LocalDevSessionResponse>('/api/auth/local/session', {
    method: 'POST',
    body: JSON.stringify({ profileId }),
  });
  if (!res.ok) {
    const env = res.data as ApiErrorEnvelope | undefined;
    throw new ApiClientError(
      env?.error?.message ?? env?.message ?? `Local development sign-in failed (HTTP ${res.status}).`,
      res.status,
      env?.error?.code ?? 'local_auth_error',
      env?.error?.requestId,
    );
  }
  return res.data;
}

export async function revokeLocalDevSession(token: string): Promise<void> {
  await apiRequest('/api/auth/local/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}
