export interface AuditRetentionPolicyConfig {
  readonly maxInMemoryEvents: number;
  readonly defaultQueryLimit: number;
  readonly maxQueryLimit: number;
  readonly retentionWindowDays: number;
  readonly maxMetadataKeys: number;
  readonly maxSummaryLength: number;
  readonly maxReasonLength: number;
}

export const DEFAULT_AUDIT_RETENTION_POLICY: AuditRetentionPolicyConfig = Object.freeze({
  maxInMemoryEvents: 1000,
  defaultQueryLimit: 25,
  maxQueryLimit: 100,
  retentionWindowDays: 90,
  maxMetadataKeys: 20,
  maxSummaryLength: 240,
  maxReasonLength: 240,
});

export function clampAuditQueryLimit(
  requestedLimit: number | undefined,
  policy: AuditRetentionPolicyConfig = DEFAULT_AUDIT_RETENTION_POLICY,
): number {
  if (requestedLimit === undefined || !Number.isFinite(requestedLimit)) {
    return policy.defaultQueryLimit;
  }
  const intLimit = Math.trunc(requestedLimit);
  return Math.max(1, Math.min(intLimit, policy.maxQueryLimit));
}

export function clampAuditQueryOffset(requestedOffset: number | undefined): number {
  if (requestedOffset === undefined || !Number.isFinite(requestedOffset)) {
    return 0;
  }
  return Math.max(0, Math.trunc(requestedOffset));
}

export function isWithinRetentionWindow(
  isoTimestamp: string,
  nowMs: number = Date.now(),
  policy: AuditRetentionPolicyConfig = DEFAULT_AUDIT_RETENTION_POLICY,
): boolean {
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) {
    return false;
  }
  const maxAgeMs = policy.retentionWindowDays * 24 * 60 * 60 * 1000;
  return nowMs - parsed <= maxAgeMs;
}
