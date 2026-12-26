import crypto from 'node:crypto';
import type { DivisionScope, UserRole } from '../../types/api';
import { ValidationError } from '../../utils/errors';
import type {
  AuditActorType,
  AuditEvent,
  AuditMetadataValue,
  AuditOutcome,
  AuditResourceType,
  AuditSource,
  CreateAuditEventInput,
} from './AuditEvent';
import {
  DEFAULT_AUDIT_RETENTION_POLICY,
  type AuditRetentionPolicyConfig,
} from './AuditRetentionPolicy';

const VALID_DIVISIONS = new Set<DivisionScope>(['all', 'adziink', 'tamkin_express']);
const VALID_ROLES = new Set<UserRole>([
  'owner',
  'ceo',
  'department_lead',
  'manager',
  'employee',
  'analyst',
]);
const VALID_ACTOR_TYPES = new Set<AuditActorType>(['human', 'AI', 'system']);
const VALID_OUTCOMES = new Set<AuditOutcome>(['success', 'denied', 'failed']);
const VALID_SOURCES = new Set<AuditSource>(['frontend', 'API', 'AI', 'workflow', 'system']);
const VALID_RESOURCE_TYPES = new Set<AuditResourceType>([
  'auth',
  'authorization',
  'intelligence',
  'workforce',
  'approval',
  'finance',
  'task',
  'goal',
  'strategy',
  'workflow',
  'integration',
  'automation',
  'webhook',
  'audit',
  'system',
]);

const ACTION_PATTERN = /^[a-z0-9][a-z0-9._-]{2,80}$/i;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9._:@-]{1,128}$/;

const REDACTED_METADATA_KEYS = new Set([
  'password',
  'passwd',
  'secret',
  'token',
  'access_token',
  'accesstoken',
  'refresh_token',
  'refreshtoken',
  'id_token',
  'idtoken',
  'authorization',
  'cookie',
  'set-cookie',
  'apikey',
  'api_key',
  'groq_api_key',
  'groqapikey',
  'gemini_api_key',
  'firebase_service_account_json',
  'privatekey',
  'private_key',
  'credentials',
  'credential',
  'prompt',
  'rawprompt',
  'raw_prompt',
  'companysnapshot',
  'company_snapshot',
  'snapshot',
  'rawbody',
  'raw_body',
  'signingsecret',
  'signing_secret',
  'salary',
  'payroll',
  'bankaccount',
  'bank_account',
  'iban',
  'webhooksecret',
  'webhook_secret',
  'clientsecret',
  'client_secret',
  'oauthcode',
  'oauth_code',
  'authcode',
  'auth_code',
  'signature',
  'x-ceo-os-signature',
]);

export function scrubAuditText(value: string, maxLength = 240): string {
  const scrubbed = value
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/gsk_[a-zA-Z0-9_-]{8,}/g, '[REDACTED_GROQ_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/sk-[a-zA-Z0-9_-]{12,}/g, '[REDACTED_API_KEY]')
    .replace(/locdev\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_LOCAL_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 [REDACTED]')
    .replace(/([?&](?:token|apiKey|api_key|secret|password)=)[^&\s]+/gi, '$1[REDACTED]');

  const trimmed = scrubbed.trim();
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength)}…` : trimmed;
}

export function sanitizeAuditMetadata(
  raw: Record<string, unknown> | undefined,
  policy: AuditRetentionPolicyConfig = DEFAULT_AUDIT_RETENTION_POLICY,
): Readonly<Record<string, AuditMetadataValue>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }

  const sanitized: Record<string, AuditMetadataValue> = {};
  const entries = Object.entries(raw).slice(0, policy.maxMetadataKeys);

  for (const [rawKey, rawValue] of entries) {
    const key = rawKey.trim().slice(0, 64);
    if (!key) continue;

    const normalizedKey = key.toLowerCase();
    if (REDACTED_METADATA_KEYS.has(normalizedKey)) {
      sanitized[key] = '[redacted]';
      continue;
    }

    if (typeof rawValue === 'string') {
      sanitized[key] = scrubAuditText(rawValue, policy.maxSummaryLength);
    } else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      sanitized[key] = rawValue;
    } else if (typeof rawValue === 'boolean') {
      sanitized[key] = rawValue;
    } else if (rawValue !== null && rawValue !== undefined) {
      sanitized[key] = '[omitted_complex_value]';
    }
  }

  return Object.keys(sanitized).length > 0 ? Object.freeze(sanitized) : undefined;
}

function canonicalPayloadForHash(event: Omit<AuditEvent, 'integrityHash'>): string {
  const sortedMetadata = event.metadata
    ? Object.keys(event.metadata)
        .sort()
        .reduce<Record<string, AuditMetadataValue>>((acc, key) => {
          acc[key] = event.metadata![key];
          return acc;
        }, {})
    : undefined;

  return JSON.stringify({
    eventId: event.eventId,
    id: event.id,
    organizationId: event.organizationId,
    divisionScope: event.divisionScope,
    actorId: event.actorId,
    actorRole: event.actorRole,
    actorType: event.actorType,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId ?? null,
    previousStateSummary: event.previousStateSummary ?? null,
    newStateSummary: event.newStateSummary ?? null,
    outcome: event.outcome,
    reason: event.reason ?? null,
    timestamp: event.timestamp,
    requestId: event.requestId,
    correlationId: event.correlationId,
    source: event.source,
    metadata: sortedMetadata ?? null,
    isDemoData: event.isDemoData,
    storageMode: event.storageMode,
  });
}

export function computeAuditIntegrityHash(event: Omit<AuditEvent, 'integrityHash'>): string {
  return crypto.createHash('sha256').update(canonicalPayloadForHash(event)).digest('hex');
}

function assertValidAuditFields(input: CreateAuditEventInput): void {
  if (typeof input.organizationId !== 'string' || !SAFE_ID_PATTERN.test(input.organizationId.trim())) {
    throw new ValidationError('Audit event requires a valid organizationId.');
  }
  if (!VALID_DIVISIONS.has(input.divisionScope)) {
    throw new ValidationError('Audit event requires a valid divisionScope.');
  }
  if (typeof input.actorId !== 'string' || input.actorId.trim().length < 2 || input.actorId.trim().length > 128) {
    throw new ValidationError('Audit event requires a valid actorId.');
  }
  if (!VALID_ROLES.has(input.actorRole)) {
    throw new ValidationError('Audit event requires a valid actorRole.');
  }
  if (!VALID_ACTOR_TYPES.has(input.actorType)) {
    throw new ValidationError('Audit event requires a valid actorType (human, AI, system).');
  }
  if (typeof input.action !== 'string' || !ACTION_PATTERN.test(input.action.trim())) {
    throw new ValidationError('Audit event requires a valid action identifier.');
  }
  if (!VALID_RESOURCE_TYPES.has(input.resourceType)) {
    throw new ValidationError('Audit event requires a valid resourceType.');
  }
  if (!VALID_OUTCOMES.has(input.outcome)) {
    throw new ValidationError('Audit event requires a valid outcome (success, denied, failed).');
  }
  if (!VALID_SOURCES.has(input.source)) {
    throw new ValidationError('Audit event requires a valid source (frontend, API, AI, workflow, system).');
  }
  if (typeof input.requestId !== 'string' || !SAFE_ID_PATTERN.test(input.requestId.trim())) {
    throw new ValidationError('Audit event requires a valid requestId.');
  }
  if ('timestamp' in (input as unknown as Record<string, unknown>)) {
    throw new ValidationError('Client-supplied audit timestamp is forbidden; timestamps are server-generated.');
  }
  if ('eventId' in (input as unknown as Record<string, unknown>)) {
    throw new ValidationError('Client-supplied eventId is forbidden; IDs are server-generated.');
  }
}

export function validateAndBuildAuditEvent(
  input: CreateAuditEventInput,
  policy: AuditRetentionPolicyConfig = DEFAULT_AUDIT_RETENTION_POLICY,
): AuditEvent {
  assertValidAuditFields(input);

  const eventId = `aud-${crypto.randomUUID()}`;
  const timestamp = new Date().toISOString();
  const requestId = input.requestId.trim();
  const correlationId =
    input.correlationId && SAFE_ID_PATTERN.test(input.correlationId.trim())
      ? input.correlationId.trim()
      : requestId;

  const baseEvent: Omit<AuditEvent, 'integrityHash'> = {
    eventId,
    id: eventId,
    organizationId: input.organizationId.trim(),
    divisionScope: input.divisionScope,
    actorId: scrubAuditText(input.actorId, 128),
    actorRole: input.actorRole,
    actorType: input.actorType,
    action: input.action.trim(),
    resourceType: input.resourceType,
    resourceId: input.resourceId ? scrubAuditText(input.resourceId, 128) : undefined,
    previousStateSummary: input.previousStateSummary
      ? scrubAuditText(input.previousStateSummary, policy.maxSummaryLength)
      : undefined,
    newStateSummary: input.newStateSummary
      ? scrubAuditText(input.newStateSummary, policy.maxSummaryLength)
      : undefined,
    outcome: input.outcome,
    reason: input.reason ? scrubAuditText(input.reason, policy.maxReasonLength) : undefined,
    timestamp,
    requestId,
    correlationId,
    source: input.source,
    metadata: sanitizeAuditMetadata(input.metadata, policy),
    isDemoData: true,
    storageMode: 'IN_MEMORY_DEMO_AUDIT',
  };

  const integrityHash = computeAuditIntegrityHash(baseEvent);
  const frozen = Object.freeze({
    ...baseEvent,
    integrityHash,
  });
  return frozen;
}

export function verifyAuditEventIntegrity(event: unknown): {
  valid: boolean;
  reason?: string;
} {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return { valid: false, reason: 'Event is not an object.' };
  }
  const candidate = event as Partial<AuditEvent>;
  if (
    typeof candidate.eventId !== 'string' ||
    typeof candidate.id !== 'string' ||
    candidate.eventId !== candidate.id ||
    typeof candidate.timestamp !== 'string' ||
    !Number.isFinite(Date.parse(candidate.timestamp)) ||
    typeof candidate.integrityHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(candidate.integrityHash) ||
    typeof candidate.organizationId !== 'string' ||
    !VALID_DIVISIONS.has(candidate.divisionScope as DivisionScope) ||
    typeof candidate.actorId !== 'string' ||
    !VALID_ROLES.has(candidate.actorRole as UserRole) ||
    !VALID_ACTOR_TYPES.has(candidate.actorType as AuditActorType) ||
    typeof candidate.action !== 'string' ||
    !ACTION_PATTERN.test(candidate.action) ||
    !VALID_RESOURCE_TYPES.has(candidate.resourceType as AuditResourceType) ||
    !VALID_OUTCOMES.has(candidate.outcome as AuditOutcome) ||
    !VALID_SOURCES.has(candidate.source as AuditSource) ||
    typeof candidate.requestId !== 'string' ||
    typeof candidate.correlationId !== 'string'
  ) {
    return { valid: false, reason: 'Malformed or incomplete audit event fields.' };
  }

  const { integrityHash, ...rest } = candidate as AuditEvent;
  const expected = computeAuditIntegrityHash(rest);
  const actualBuf = Buffer.from(integrityHash, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { valid: false, reason: 'Integrity checksum mismatch (record modified or corrupted).' };
  }

  return { valid: true };
}
