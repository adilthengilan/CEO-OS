import { CANONICAL_ORGANIZATION_ID } from '../shared/domain/isolation';
import type { TokenVerifier } from '../server/src/core/auth/firebaseTokenVerifier';
import type { AuthenticatedContext, VerifiedTokenClaims } from '../server/src/types/api';
import { ForbiddenError, UnauthorizedError } from '../server/src/utils/errors';

export const TEST_OWNER_TOKEN = 'test-owner-token';

export const TEST_OWNER_CLAIMS: VerifiedTokenClaims = {
  uid: 'uid-test-owner-01',
  email: 'tariq@adziinkgroup.example',
  emailVerified: true,
  displayName: 'Tariq Al-Mansoori (Test)',
  organizationId: CANONICAL_ORGANIZATION_ID,
  role: 'owner',
  allowedDivisions: ['adziink', 'tamkin_express'],
  accountStatus: 'active',
};

export const TEST_OWNER_AUTH_CONTEXT: AuthenticatedContext = {
  authenticated: true,
  authMode: 'test-verified-token',
  actorId: TEST_OWNER_CLAIMS.uid,
  uid: TEST_OWNER_CLAIMS.uid,
  email: TEST_OWNER_CLAIMS.email,
  emailVerified: TEST_OWNER_CLAIMS.emailVerified,
  displayName: TEST_OWNER_CLAIMS.displayName,
  role: TEST_OWNER_CLAIMS.role,
  organizationId: TEST_OWNER_CLAIMS.organizationId,
  allowedDivisions: TEST_OWNER_CLAIMS.allowedDivisions,
  accountStatus: TEST_OWNER_CLAIMS.accountStatus,
};

export const TEST_OWNER_HEADERS: Record<string, string> = {
  Authorization: `Bearer ${TEST_OWNER_TOKEN}`,
};

export function createTestTokenVerifier(
  tokens: Record<string, VerifiedTokenClaims | Error> = {
    [TEST_OWNER_TOKEN]: TEST_OWNER_CLAIMS,
  },
): TokenVerifier {
  return {
    async verifyIdToken(idToken: string): Promise<VerifiedTokenClaims> {
      const entry = tokens[idToken];
      if (!entry) {
        throw new UnauthorizedError('Invalid test authentication token.');
      }
      if (entry instanceof Error) {
        throw entry;
      }
      if (entry.accountStatus !== 'active') {
        throw new ForbiddenError(`Account access denied (${entry.accountStatus}).`);
      }
      return entry;
    },
  };
}
