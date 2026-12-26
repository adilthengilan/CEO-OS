import crypto from 'node:crypto';
import type { Request } from 'express';
import {
  isVerifiedLocalHost,
  loadBackendConfig,
  type BackendEnvConfig,
} from '../../config/env';
import type {
  DivisionId,
  UserRole,
  VerifiedTokenClaims,
} from '../../types/api';
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors';
import { getPermissionsForRole, type BackendPermission } from '../permissions/rbacPolicy';

export const LOCAL_DEV_AUTH_MODE = 'LOCAL_DEVELOPMENT_AUTH' as const;
export const LOCAL_DEV_ORGANIZATION_ID = 'org_ceo_os_dev' as const;
export const LOCAL_DEV_TOKEN_PREFIX = 'locdev.' as const;
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export interface LocalDevIdentityRecord extends VerifiedTokenClaims {
  readonly profileId: string;
  readonly label: string;
  readonly description: string;
}

export interface LocalDevPublicProfile {
  readonly profileId: string;
  readonly label: string;
  readonly description: string;
  readonly uid: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly organizationId: string;
  readonly allowedDivisions: readonly DivisionId[];
  readonly accountStatus: 'active';
  readonly sessionLabel: typeof LOCAL_DEV_AUTH_MODE;
  readonly permissions: readonly BackendPermission[];
}

interface SignedLocalDevPayload {
  readonly profileId: string;
  readonly jti: string;
  readonly iat: number;
  readonly exp: number;
  readonly authMode: typeof LOCAL_DEV_AUTH_MODE;
}

/**
 * Authoritative server-defined test identities for all 6 RBAC roles.
 * Client requests may only select a profileId; role, organizationId,
 * allowedDivisions, and permissions are strictly controlled by the server.
 */
const LOCAL_DEV_IDENTITIES: readonly LocalDevIdentityRecord[] = [
  {
    profileId: 'local-dev-owner',
    label: 'Owner',
    description: 'Full executive governance, financials, targets, workforce, and approvals.',
    uid: 'local_dev_owner',
    email: 'owner@local.ceo-os.dev',
    emailVerified: true,
    displayName: 'Tariq Al-Mansoori (Local Owner)',
    organizationId: LOCAL_DEV_ORGANIZATION_ID,
    role: 'owner',
    allowedDivisions: ['adziink', 'tamkin_express'],
    accountStatus: 'active',
  },
  {
    profileId: 'local-dev-ceo',
    label: 'CEO',
    description: 'Executive leadership across Adziink & Tamkin Express including workflow approvals.',
    uid: 'local_dev_ceo',
    email: 'ceo@local.ceo-os.dev',
    emailVerified: true,
    displayName: 'Executive CEO (Local Dev)',
    organizationId: LOCAL_DEV_ORGANIZATION_ID,
    role: 'ceo',
    allowedDivisions: ['adziink', 'tamkin_express'],
    accountStatus: 'active',
  },
  {
    profileId: 'local-dev-department-lead',
    label: 'Department Lead',
    description: 'Division & department leadership with task, strategy, and approval authority.',
    uid: 'local_dev_department_lead',
    email: 'lead@local.ceo-os.dev',
    emailVerified: true,
    displayName: 'Department Lead (Local Dev)',
    organizationId: LOCAL_DEV_ORGANIZATION_ID,
    role: 'department_lead',
    allowedDivisions: ['adziink', 'tamkin_express'],
    accountStatus: 'active',
  },
  {
    profileId: 'local-dev-manager',
    label: 'Manager',
    description: 'Operational manager for tasks and workflow drafts without approval authority.',
    uid: 'local_dev_manager',
    email: 'manager@local.ceo-os.dev',
    emailVerified: true,
    displayName: 'Operations Manager (Local Dev)',
    organizationId: LOCAL_DEV_ORGANIZATION_ID,
    role: 'manager',
    allowedDivisions: ['adziink', 'tamkin_express'],
    accountStatus: 'active',
  },
  {
    profileId: 'local-dev-employee',
    label: 'Employee',
    description: 'Operational contributor; can create/update tasks but cannot mutate strategy or approve.',
    uid: 'local_dev_employee',
    email: 'employee@local.ceo-os.dev',
    emailVerified: true,
    displayName: 'Operations Specialist (Local Dev)',
    organizationId: LOCAL_DEV_ORGANIZATION_ID,
    role: 'employee',
    allowedDivisions: ['adziink', 'tamkin_express'],
    accountStatus: 'active',
  },
  {
    profileId: 'local-dev-analyst',
    label: 'Analyst',
    description: 'Read-only analytical access across dashboards and AI briefings; mutations blocked.',
    uid: 'local_dev_analyst',
    email: 'analyst@local.ceo-os.dev',
    emailVerified: true,
    displayName: 'Business Analyst (Local Dev)',
    organizationId: LOCAL_DEV_ORGANIZATION_ID,
    role: 'analyst',
    allowedDivisions: ['adziink', 'tamkin_express'],
    accountStatus: 'active',
  },
] as const;

const IDENTITY_BY_PROFILE_ID = new Map<string, LocalDevIdentityRecord>(
  LOCAL_DEV_IDENTITIES.map((entry) => [entry.profileId, entry]),
);

function extractHostname(rawHostHeader: string | undefined): string {
  if (!rawHostHeader) return '';
  const trimmed = rawHostHeader.trim();
  if (trimmed.startsWith('[')) {
    const endBracket = trimmed.indexOf(']');
    return endBracket > 0 ? trimmed.slice(1, endBracket).toLowerCase() : '';
  }
  const colonIdx = trimmed.indexOf(':');
  return (colonIdx >= 0 ? trimmed.slice(0, colonIdx) : trimmed).toLowerCase();
}

export function isVerifiedLocalRequest(
  req: Request,
  config: BackendEnvConfig = loadBackendConfig(),
): boolean {
  if (!config.localAuthEnabled || config.nodeEnv !== 'development') {
    return false;
  }
  const headerHost = extractHostname(req.header('host'));
  const primaryHost = headerHost || extractHostname(req.hostname);
  if (!primaryHost || !isVerifiedLocalHost(primaryHost, config.localDevAllowedHosts)) {
    return false;
  }

  const rawForwarded = req.header('x-forwarded-host');
  if (rawForwarded) {
    const forwardedHosts = rawForwarded
      .split(',')
      .map((part) => extractHostname(part))
      .filter(Boolean);
    if (
      forwardedHosts.length === 0 ||
      forwardedHosts.some((host) => !isVerifiedLocalHost(host, config.localDevAllowedHosts))
    ) {
      return false;
    }
  }

  return true;
}

export function assertLocalDevAuthActive(
  req: Request,
  config: BackendEnvConfig = loadBackendConfig(),
): BackendEnvConfig {
  if (!config.localAuthEnabled || config.nodeEnv !== 'development') {
    throw new NotFoundError('Local development authentication endpoint is disabled.');
  }
  if (!isVerifiedLocalRequest(req, config)) {
    throw new ForbiddenError(
      'Local development authentication is restricted to verified local development hosts.',
    );
  }
  return config;
}

export class LocalDevAuthService {
  private readonly signingSecret: Buffer;
  private readonly revokedJtis = new Map<string, number>();
  private readonly maxRevokedJtis = 2_000;

  constructor(secret: Buffer = crypto.randomBytes(32)) {
    this.signingSecret = secret;
  }

  private pruneRevokedJtis(nowSec: number): void {
    for (const [jti, exp] of this.revokedJtis.entries()) {
      if (exp <= nowSec) {
        this.revokedJtis.delete(jti);
      }
    }
    if (this.revokedJtis.size > this.maxRevokedJtis) {
      const excess = this.revokedJtis.size - this.maxRevokedJtis;
      const keys = this.revokedJtis.keys();
      for (let i = 0; i < excess; i += 1) {
        const k = keys.next().value;
        if (k) this.revokedJtis.delete(k);
      }
    }
  }

  private signSegment(encodedPayload: string): string {
    return crypto
      .createHmac('sha256', this.signingSecret)
      .update(encodedPayload)
      .digest('base64url');
  }

  listPublicProfiles(config: BackendEnvConfig = loadBackendConfig()): LocalDevPublicProfile[] {
    if (!config.localAuthEnabled || config.nodeEnv !== 'development') {
      throw new NotFoundError('Local development authentication is disabled.');
    }

    return LOCAL_DEV_IDENTITIES.map((entry) => ({
      profileId: entry.profileId,
      label: entry.label,
      description: entry.description,
      uid: entry.uid,
      email: entry.email ?? '',
      displayName: entry.displayName ?? entry.label,
      role: entry.role,
      organizationId: entry.organizationId,
      allowedDivisions: entry.allowedDivisions,
      accountStatus: 'active',
      sessionLabel: LOCAL_DEV_AUTH_MODE,
      permissions: getPermissionsForRole(entry.role),
    }));
  }

  issueSession(
    profileId: string,
    config: BackendEnvConfig = loadBackendConfig(),
  ): {
    token: string;
    expiresAt: string;
    claims: VerifiedTokenClaims;
    permissions: BackendPermission[];
  } {
    if (!config.localAuthEnabled || config.nodeEnv !== 'development') {
      throw new ForbiddenError('Local development authentication is disabled.');
    }

    const identity = IDENTITY_BY_PROFILE_ID.get(profileId.trim());
    if (!identity) {
      throw new ValidationError(
        `Unknown local development profileId "${profileId}". Select one of the 6 predefined roles.`,
        { field: 'profileId' },
      );
    }

    if (identity.organizationId !== config.organizationId) {
      throw new ForbiddenError(
        'Local development identity organization does not match active workspace organization.',
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + SESSION_TTL_SECONDS;
    const payload: SignedLocalDevPayload = {
      profileId: identity.profileId,
      jti: crypto.randomUUID(),
      iat: nowSec,
      exp: expSec,
      authMode: LOCAL_DEV_AUTH_MODE,
    };

    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = this.signSegment(encodedPayload);

    return {
      token: `${LOCAL_DEV_TOKEN_PREFIX}${encodedPayload}.${signature}`,
      expiresAt: new Date(expSec * 1000).toISOString(),
      claims: {
        uid: identity.uid,
        email: identity.email,
        emailVerified: identity.emailVerified,
        displayName: identity.displayName,
        organizationId: identity.organizationId,
        role: identity.role,
        allowedDivisions: identity.allowedDivisions,
        accountStatus: identity.accountStatus,
      },
      permissions: getPermissionsForRole(identity.role),
    };
  }

  verifySessionToken(
    token: string,
    config: BackendEnvConfig = loadBackendConfig(),
  ): VerifiedTokenClaims {
    if (!config.localAuthEnabled || config.nodeEnv !== 'development') {
      throw new UnauthorizedError('Local development authentication is disabled.');
    }

    if (!token.startsWith(LOCAL_DEV_TOKEN_PREFIX)) {
      throw new UnauthorizedError('Invalid local development token format.');
    }

    const rest = token.slice(LOCAL_DEV_TOKEN_PREFIX.length);
    const dotIdx = rest.indexOf('.');
    if (dotIdx <= 0 || dotIdx === rest.length - 1) {
      throw new UnauthorizedError('Malformed local development token.');
    }

    const encodedPayload = rest.slice(0, dotIdx);
    const providedSig = rest.slice(dotIdx + 1);
    const expectedSig = this.signSegment(encodedPayload);

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new UnauthorizedError('Invalid local development token signature.');
    }

    let payload: Partial<SignedLocalDevPayload>;
    try {
      payload = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8'),
      ) as Partial<SignedLocalDevPayload>;
    } catch {
      throw new UnauthorizedError('Malformed local development token payload.');
    }

    if (
      payload.authMode !== LOCAL_DEV_AUTH_MODE ||
      typeof payload.profileId !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      throw new UnauthorizedError('Invalid local development token claims.');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    this.pruneRevokedJtis(nowSec);
    if (this.revokedJtis.has(payload.jti)) {
      throw new UnauthorizedError('Local development session has been signed out.');
    }

    if (nowSec >= payload.exp) {
      throw new UnauthorizedError('Local development session has expired. Please sign in again.');
    }

    // Resolve authoritative identity strictly from server registry (never trust payload roles)
    const identity = IDENTITY_BY_PROFILE_ID.get(payload.profileId);
    if (!identity) {
      throw new UnauthorizedError('Local development identity no longer exists.');
    }

    if (identity.organizationId !== config.organizationId) {
      throw new ForbiddenError(
        'Authenticated account does not belong to this workspace organization.',
      );
    }

    return {
      uid: identity.uid,
      email: identity.email,
      emailVerified: identity.emailVerified,
      displayName: identity.displayName,
      organizationId: identity.organizationId,
      role: identity.role,
      allowedDivisions: identity.allowedDivisions,
      accountStatus: identity.accountStatus,
    };
  }

  revokeSessionToken(token: string): void {
    if (!token.startsWith(LOCAL_DEV_TOKEN_PREFIX)) return;
    const rest = token.slice(LOCAL_DEV_TOKEN_PREFIX.length);
    const dotIdx = rest.indexOf('.');
    if (dotIdx <= 0 || dotIdx === rest.length - 1) return;

    const encodedPayload = rest.slice(0, dotIdx);
    const providedSig = rest.slice(dotIdx + 1);
    const expectedSig = this.signSegment(encodedPayload);

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return;
    }

    try {
      const payload = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8'),
      ) as Partial<SignedLocalDevPayload>;
      if (typeof payload.jti === 'string' && payload.jti) {
        const nowSec = Math.floor(Date.now() / 1000);
        const expSec = typeof payload.exp === 'number' ? payload.exp : nowSec + SESSION_TTL_SECONDS;
        this.revokedJtis.set(payload.jti, expSec);
        this.pruneRevokedJtis(nowSec);
      }
    } catch {
      // Ignore malformed payload on signout
    }
  }
}

export const defaultLocalDevAuthService = new LocalDevAuthService();
