import crypto from 'node:crypto';
import type { DivisionId } from '../../types/api';
import { redactCredentialFields } from './IntegrationCredentialProvider';

export interface WebhookVerificationInput {
  readonly providerId: string;
  readonly organizationId: string;
  readonly divisionId: DivisionId;
  readonly eventId: string;
  readonly eventType: string;
  readonly idempotencyKey: string;
  readonly timestampHeader: string;
  readonly signatureHeader: string;
  readonly rawBody: string;
  readonly payload: Record<string, unknown>;
}

export interface WebhookVerificationResult {
  readonly accepted: boolean;
  readonly duplicate: boolean;
  readonly status:
    | 'ACCEPTED_SIMULATED'
    | 'DUPLICATE_IDEMPOTENT'
    | 'INVALID_SIGNATURE'
    | 'EXPIRED_TIMESTAMP'
    | 'REPLAY_DETECTED'
    | 'INVALID_EVENT'
    | 'CROSS_ORG_DENIED';
  readonly reason: string;
  readonly sanitizedPayload: Readonly<Record<string, string | number | boolean>>;
  readonly verifiedAt: string;
  readonly mutatedCompanyData: false;
}

export interface WebhookSignatureVerifier {
  readonly algorithm: 'HMAC-SHA256';
  sign(secret: string, timestamp: string, rawBody: string): string;
  verify(secret: string, timestamp: string, rawBody: string, signatureHeader: string): boolean;
}

/**
 * Constant-time HMAC-SHA256 verifier for signed inbound and outbound webhooks.
 */
export class HmacSha256WebhookVerifier implements WebhookSignatureVerifier {
  readonly algorithm = 'HMAC-SHA256' as const;

  sign(secret: string, timestamp: string, rawBody: string): string {
    const mac = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');
    return `sha256=${mac}`;
  }

  verify(secret: string, timestamp: string, rawBody: string, signatureHeader: string): boolean {
    if (!secret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return false;
    }
    const expected = this.sign(secret, timestamp, rawBody);
    const actualBuf = Buffer.from(signatureHeader.trim(), 'utf8');
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (actualBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
}

export interface OutboundWebhookEnvelope {
  readonly envelopeId: string;
  readonly providerId: string;
  readonly organizationId: string;
  readonly divisionId: DivisionId;
  readonly eventType: string;
  readonly idempotencyKey: string;
  readonly timestamp: string;
  readonly signaturePreview: string;
  readonly sanitizedPayload: Readonly<Record<string, string | number | boolean>>;
  readonly executionMode: 'DRY_RUN';
  readonly simulationStatus: 'SIMULATED';
  readonly httpSent: false;
}

const SAFE_EVENT_ID = /^[a-zA-Z0-9._:-]{3,128}$/;
const SAFE_EVENT_TYPE = /^[a-zA-Z0-9._-]{3,80}$/;

/**
 * Validates simulated inbound webhooks with signature check, timestamp tolerance,
 * replay protection, idempotency deduplication, org/division isolation, and
 * sanitized logging. Never mutates operational company data or sends HTTP requests.
 */
export class SimulatedWebhookProcessor {
  private readonly verifier: WebhookSignatureVerifier;
  private readonly toleranceMs: number;
  private readonly seenSignatures = new Map<string, number>();
  private readonly idempotencyKeys = new Map<string, number>();
  private readonly retentionMs: number;
  private readonly maxCacheEntries: number;

  constructor(options?: {
    verifier?: WebhookSignatureVerifier;
    toleranceSeconds?: number;
    retentionSeconds?: number;
    maxCacheEntries?: number;
  }) {
    this.verifier = options?.verifier ?? new HmacSha256WebhookVerifier();
    this.toleranceMs = (options?.toleranceSeconds ?? 300) * 1000;
    this.retentionMs = (options?.retentionSeconds ?? 900) * 1000;
    this.maxCacheEntries = Math.max(50, options?.maxCacheEntries ?? 5_000);
  }

  private pruneExpired(nowMs: number): void {
    for (const [key, expiresAt] of this.seenSignatures.entries()) {
      if (expiresAt <= nowMs) this.seenSignatures.delete(key);
    }
    for (const [key, expiresAt] of this.idempotencyKeys.entries()) {
      if (expiresAt <= nowMs) this.idempotencyKeys.delete(key);
    }
    const trim = (map: Map<string, number>) => {
      if (map.size <= this.maxCacheEntries) return;
      const excess = map.size - this.maxCacheEntries;
      const keys = map.keys();
      for (let i = 0; i < excess; i += 1) {
        const k = keys.next().value;
        if (k) map.delete(k);
      }
    };
    trim(this.seenSignatures);
    trim(this.idempotencyKeys);
  }

  verifyInbound(params: {
    input: WebhookVerificationInput;
    expectedOrganizationId: string;
    signingSecret: string;
    nowMs?: number;
  }): WebhookVerificationResult {
    const nowMs = params.nowMs ?? Date.now();
    this.pruneExpired(nowMs);

    const { input } = params;
    const verifiedAt = new Date(nowMs).toISOString();
    const sanitizedPayload = redactCredentialFields(input.payload);

    if (
      !SAFE_EVENT_ID.test(input.eventId) ||
      !SAFE_EVENT_TYPE.test(input.eventType) ||
      !SAFE_EVENT_ID.test(input.idempotencyKey) ||
      (input.divisionId !== 'adziink' && input.divisionId !== 'tamkin_express')
    ) {
      return {
        accepted: false,
        duplicate: false,
        status: 'INVALID_EVENT',
        reason: 'Webhook event metadata failed schema validation.',
        sanitizedPayload,
        verifiedAt,
        mutatedCompanyData: false,
      };
    }

    if (input.organizationId !== params.expectedOrganizationId) {
      return {
        accepted: false,
        duplicate: false,
        status: 'CROSS_ORG_DENIED',
        reason: 'Webhook organizationId does not match the authorized tenant boundary.',
        sanitizedPayload,
        verifiedAt,
        mutatedCompanyData: false,
      };
    }

    const parsedTs = Number(input.timestampHeader);
    const tsMs = Number.isFinite(parsedTs)
      ? parsedTs > 1e12
        ? parsedTs
        : parsedTs * 1000
      : Date.parse(input.timestampHeader);

    if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > this.toleranceMs) {
      return {
        accepted: false,
        duplicate: false,
        status: 'EXPIRED_TIMESTAMP',
        reason: 'Webhook timestamp is missing or outside the accepted replay window.',
        sanitizedPayload,
        verifiedAt,
        mutatedCompanyData: false,
      };
    }

    const sigValid = this.verifier.verify(
      params.signingSecret,
      input.timestampHeader,
      input.rawBody,
      input.signatureHeader,
    );
    if (!sigValid) {
      return {
        accepted: false,
        duplicate: false,
        status: 'INVALID_SIGNATURE',
        reason: 'Webhook HMAC-SHA256 signature verification failed.',
        sanitizedPayload,
        verifiedAt,
        mutatedCompanyData: false,
      };
    }

    const idempKey = `${input.organizationId}::${input.providerId}::${input.idempotencyKey}`;
    if (this.idempotencyKeys.has(idempKey)) {
      return {
        accepted: true,
        duplicate: true,
        status: 'DUPLICATE_IDEMPOTENT',
        reason: 'Webhook event already processed under this idempotency key.',
        sanitizedPayload,
        verifiedAt,
        mutatedCompanyData: false,
      };
    }

    const replayKey = `${input.organizationId}::${input.signatureHeader}`;
    if (this.seenSignatures.has(replayKey)) {
      return {
        accepted: false,
        duplicate: false,
        status: 'REPLAY_DETECTED',
        reason: 'Webhook signature was already seen within the replay-protection window.',
        sanitizedPayload,
        verifiedAt,
        mutatedCompanyData: false,
      };
    }

    this.seenSignatures.set(replayKey, nowMs + this.toleranceMs);
    this.idempotencyKeys.set(idempKey, nowMs + this.retentionMs);

    return {
      accepted: true,
      duplicate: false,
      status: 'ACCEPTED_SIMULATED',
      reason: 'Webhook signature, timestamp, replay, and idempotency checks passed (SIMULATED).',
      sanitizedPayload,
      verifiedAt,
      mutatedCompanyData: false,
    };
  }

  prepareOutboundEnvelope(params: {
    providerId: string;
    organizationId: string;
    divisionId: DivisionId;
    eventType: string;
    payload: Record<string, unknown>;
    idempotencyKey?: string;
  }): OutboundWebhookEnvelope {
    const timestamp = new Date().toISOString();
    const sanitizedPayload = redactCredentialFields(params.payload);
    const idempotencyKey = params.idempotencyKey ?? `idem-${crypto.randomUUID()}`;
    return {
      envelopeId: `wh-env-${crypto.randomUUID()}`,
      providerId: params.providerId,
      organizationId: params.organizationId,
      divisionId: params.divisionId,
      eventType: params.eventType,
      idempotencyKey,
      timestamp,
      signaturePreview: 'sha256=<signed_server_side_only>',
      sanitizedPayload,
      executionMode: 'DRY_RUN',
      simulationStatus: 'SIMULATED',
      httpSent: false,
    };
  }
}
