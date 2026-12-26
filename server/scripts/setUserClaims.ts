/**
 * Server-side Admin CLI script for setting verified CEO OS custom claims on a Firebase user.
 *
 * SECURITY:
 * - Never expose this logic as a public HTTP endpoint.
 * - Requires Firebase Admin credentials (GOOGLE_APPLICATION_CREDENTIALS,
 *   FIREBASE_SERVICE_ACCOUNT_JSON, or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY)
 *   with Firebase Authentication Admin permissions (roles/firebaseauth.admin).
 *
 * Example usage:
 *   npx tsx server/scripts/setUserClaims.ts \
 *     --email ceo@adziinkgroup.com \
 *     --org org_ceo_os_dev \
 *     --role owner \
 *     --divisions adziink,tamkin_express \
 *     --status active
 */
import dotenv from 'dotenv';
import { normalizeDivisionId } from '../../shared/domain/isolation';
import { loadBackendConfig } from '../src/config/env';
import { getFirebaseAdminAuth } from '../src/core/auth/firebaseAdmin';
import {
  ALLOWED_ACCOUNT_STATUSES,
  ALLOWED_USER_ROLES,
  type AccountStatus,
  type DivisionId,
  type UserRole,
} from '../src/types/api';

dotenv.config();

interface CliArgs {
  uid?: string;
  email?: string;
  org: string;
  role: UserRole;
  divisions: DivisionId[];
  status: AccountStatus;
  revoke: boolean;
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  const map = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    if (key === 'revoke') {
      map.set('revoke', true);
      continue;
    }
    const nextVal = argv[i + 1];
    if (!nextVal || nextVal.startsWith('--')) {
      throw new Error(`Missing value for --${key}`);
    }
    map.set(key, nextVal.trim());
    i += 1;
  }

  const config = loadBackendConfig();
  const uid = typeof map.get('uid') === 'string' ? String(map.get('uid')) : undefined;
  const email = typeof map.get('email') === 'string' ? String(map.get('email')) : undefined;
  if (!uid && !email) {
    throw new Error('Either --uid <firebaseUid> or --email <userEmail> is required.');
  }

  const org =
    typeof map.get('org') === 'string' && String(map.get('org'))
      ? String(map.get('org'))
      : config.organizationId;

  const rawRole = String(map.get('role') ?? '');
  if (!ALLOWED_USER_ROLES.includes(rawRole as UserRole)) {
    throw new Error(`--role must be one of: ${ALLOWED_USER_ROLES.join(', ')}`);
  }

  const rawDivisions = String(map.get('divisions') ?? '')
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
  if (rawDivisions.length === 0) {
    throw new Error('--divisions must include at least one of: adziink, tamkin_express');
  }
  const divisions: DivisionId[] = [];
  for (const rawDiv of rawDivisions) {
    const norm = normalizeDivisionId(rawDiv);
    if (!norm) {
      throw new Error(`Unsupported division "${rawDiv}". Allowed: adziink, tamkin_express`);
    }
    if (!divisions.includes(norm)) {
      divisions.push(norm);
    }
  }

  const rawStatus = String(map.get('status') ?? 'active');
  if (!ALLOWED_ACCOUNT_STATUSES.includes(rawStatus as AccountStatus)) {
    throw new Error(`--status must be one of: ${ALLOWED_ACCOUNT_STATUSES.join(', ')}`);
  }

  return {
    uid,
    email,
    org,
    role: rawRole as UserRole,
    divisions,
    status: rawStatus as AccountStatus,
    revoke: Boolean(map.get('revoke')),
  };
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const auth = getFirebaseAdminAuth();
  if (!auth) {
    throw new Error(
      'Firebase Admin SDK is not configured. Set FIREBASE_PROJECT_ID and Admin credentials.',
    );
  }

  const user = args.uid
    ? await auth.getUser(args.uid)
    : await auth.getUserByEmail(args.email!);

  const claims = {
    organizationId: args.org,
    role: args.role,
    allowedDivisions: args.divisions,
    accountStatus: args.status,
  };

  await auth.setCustomUserClaims(user.uid, claims);

  if (args.revoke || args.status !== 'active') {
    await auth.revokeRefreshTokens(user.uid);
  }

  console.log(
    JSON.stringify(
      {
        status: 'claims_updated',
        uid: user.uid,
        email: user.email ?? null,
        claims,
        refreshTokensRevoked: args.revoke || args.status !== 'active',
        note: 'User must sign out and sign back in (or refresh ID token) for updated claims to take effect.',
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('Failed to assign custom claims:', err instanceof Error ? err.message : err);
  process.exit(1);
});
