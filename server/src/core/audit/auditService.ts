import { AuditQueryService } from './AuditQueryService';
import { AuditService } from './AuditRecorder';
import { InMemoryAuditRepository } from './InMemoryAuditRepository';

export type {
  AuditActorType,
  AuditEvent,
  AuditMetadataValue,
  AuditOutcome,
  AuditResourceType,
  AuditSource,
  CreateAuditEventInput,
} from './AuditEvent';
export type {
  AuditIntegrityReport,
  AuditQueryFilters,
  AuditQueryResult,
  AuditRepository,
  AuditSummaryResult,
} from './AuditRepository';
export {
  DEFAULT_AUDIT_RETENTION_POLICY,
  clampAuditQueryLimit,
  clampAuditQueryOffset,
  isWithinRetentionWindow,
  type AuditRetentionPolicyConfig,
} from './AuditRetentionPolicy';
export {
  computeAuditIntegrityHash,
  sanitizeAuditMetadata,
  scrubAuditText,
  validateAndBuildAuditEvent,
  verifyAuditEventIntegrity,
} from './AuditEventValidator';
export { InMemoryAuditRepository } from './InMemoryAuditRepository';
export { AuditService, type LegacyAuditAppendInput } from './AuditRecorder';
export {
  AuditQueryService,
  type AuditActivityStreams,
  type AuditListParams,
} from './AuditQueryService';
export { getRequestCorrelation } from './AuditCorrelation';

const defaultAuditRepository = new InMemoryAuditRepository();

export const auditRepository = defaultAuditRepository;
export const auditService = new AuditService(defaultAuditRepository);
export const auditQueryService = new AuditQueryService(defaultAuditRepository);
