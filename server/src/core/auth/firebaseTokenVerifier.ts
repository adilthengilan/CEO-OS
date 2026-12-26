import type { DecodedIdToken } from 'firebase-admin/auth';
import { normalizeDivisionId } from '../../../../shared/domain/isolation';
import { loadBackendConfig } from '../../config/env';
import {
  ALLOWED_ACCOUNT_STATUSES,
  ALLOWED_USER_ROLES,
  type AccountStatus,
  type DivisionId,
  type UserRole,
  type VerifiedTokenClaims,
} from '../../types/api';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors';
import { getFirebaseAdminAuth } from './firebaseAdmin';

export interface TokenVerifier {
  verifyIdToken(idToken: string): Promise<VerifiedTokenClaims>;
}

const ROLE_SET = new Set<string>(ALLOWED_USER_ROLES);
const STATUS_SET = new Set<string>(ALLOWED_ACCOUNT_STATUSES);

/**
 * Extracts and strictly validates verified custom claims from a decoded Firebase ID token.
 * Fails closed whenever organizationId, role, allowedDivisions, or active accountStatus
 * is missing, invalid, or mismatched. Never defaults missing claims to elevated access.
 */
export function validateDecodedClaims(
  decoded: Partial<DecodedIdToken> & Record<string, unknown>,
  expectedOrganizationId: string,
): VerifiedTokenClaims {
  const uid = typeof decoded.uid === 'string' ? decoded.uid.trim() : '';
  if (!uid) {
    throw new UnauthorizedError('Verified token is missing subject uid.');
  }

  const rawOrg = decoded.organizationId;
  const organizationId = typeof rawOrg === 'string' ? rawOrg.trim() : '';
  if (!organizationId) {
    throw new ForbiddenError(
      'Authenticated account is missing an organization assignment claim. Contact an administrator.',
    );
  }
  if (organizationId !== expectedOrganizationId) {
    throw new ForbiddenError(
      'Authenticated account does not belong to this workspace organization.',
    );
  }

  const rawRole = decoded.role;
  const role = typeof rawRole === 'string' ? rawRole.trim() : '';
  if (!role || !ROLE_SET.has(role)) {
    throw new ForbiddenError(
      'Authenticated account is missing a valid role claim. Contact an administrator.',
    );
  }

  const rawDivisions = decoded.allowedDivisions;
  if (!Array.isArray(rawDivisions) || rawDivisions.length === 0) {
    throw new ForbiddenError(
      'Authenticated account is missing valid division access claims. Contact an administrator.',
    );
  }

  const normalizedDivisions = new Set<DivisionId>();
  for (const item of rawDivisions) {
    if (typeof item !== 'string') {
      throw new ForbiddenError('Authenticated account contains an invalid division claim.');
    }
    const norm = normalizeDivisionId(item);
    if (!norm) {
      throw new ForbiddenError(
        `Authenticated account references unsupported division "${item.trim()}".`,
      );
    }
    normalizedDivisions.add(norm);
  }

  const rawStatus = decoded.accountStatus;
  const accountStatus = typeof rawStatus === 'string' ? rawStatus.trim() : '';
  if (!accountStatus || !STATUS_SET.has(accountStatus)) {
    throw new ForbiddenError(
      'Authenticated account is missing a valid accountStatus claim. Contact an administrator.',
    );
  }
  if (accountStatus !== 'active') {
    throw new ForbiddenError(
      `Account access is disabled (accountStatus: "${accountStatus}"). Contact an administrator.`,
    );
  }

  return {
    uid,
    email: typeof decoded.email === 'string' ? decoded.email.trim() : undefined,
    emailVerified: Boolean(decoded.email_verified),
    displayName:
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim()
        : typeof decoded.email === 'string'
          ? decoded.email.split('@')[0]
          : undefined,
    organizationId,
    role: role as UserRole,
    allowedDivisions: Array.from(normalizedDivisions),
    accountStatus: accountStatus as AccountStatus,
  };
}

function mapFirebaseVerifyError(err: unknown): UnauthorizedError | ForbiddenError {
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
    return err;
  }

  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  if (code === 'auth/id-token-expired') {
    return new UnauthorizedError('Authentication token has expired. Please sign in again.');
  }
  if (code === 'auth/id-token-revoked') {
    return new UnauthorizedError('Authentication session has been revoked. Please sign in again.');
  }
  if (code === 'auth/user-disabled') {
    return new ForbiddenError('User account has been disabled.');
  }
  if (
    code === 'auth/argument-error' ||
    code === 'auth/invalid-id-token' ||
    code === 'auth/invalid-argument'
  ) {
    return new UnauthorizedError('Malformed or invalid authentication token.');
  }

  return new UnauthorizedError('Authentication token verification failed.');
}

export class FirebaseAdminTokenVerifier implements TokenVerifier {
  async verifyIdToken(idToken: string): Promise<VerifiedTokenClaims> {
    const trimmed = idToken.trim();
    if (!trimmed) {
      throw new UnauthorizedError('Missing authentication bearer token.');
    }

    const config = loadBackendConfig();
    const auth = getFirebaseAdminAuth();
    if (!auth) {
      throw new UnauthorizedError(
        'Server authentication provider is not configured. Access denied.',
      );
    }

    let decoded: DecodedIdToken;
    try {
      decoded = await auth.verifyIdToken(trimmed, config.firebaseCheckRevoked);
    } catch (err) {
      throw mapFirebaseVerifyError(err);
    }

    return validateDecodedClaims(
      decoded as Partial<DecodedIdToken> & Record<string, unknown>,
      config.organizationId,
    );
  }
}

export const defaultFirebaseTokenVerifier: TokenVerifier = new FirebaseAdminTokenVerifier();
