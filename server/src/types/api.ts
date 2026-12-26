import type { CanonicalDivisionId, DivisionFilterScope } from '../../../shared/domain/models';

export const ALLOWED_USER_ROLES = [
  'owner',
  'ceo',
  'department_lead',
  'manager',
  'employee',
  'analyst',
] as const;

export type UserRole = (typeof ALLOWED_USER_ROLES)[number];

export const ALLOWED_ACCOUNT_STATUSES = ['active', 'suspended', 'disabled', 'pending'] as const;

export type AccountStatus = (typeof ALLOWED_ACCOUNT_STATUSES)[number];

export type DivisionId = CanonicalDivisionId;

export type DivisionScope = DivisionFilterScope;

export interface VerifiedTokenClaims {
  readonly uid: string;
  readonly email?: string;
  readonly emailVerified: boolean;
  readonly displayName?: string;
  readonly organizationId: string;
  readonly role: UserRole;
  readonly allowedDivisions: readonly DivisionId[];
  readonly accountStatus: AccountStatus;
}

export interface AuthenticatedContext {
  readonly authenticated: boolean;
  readonly authMode:
    | 'unauthenticated'
    | 'firebase-id-token'
    | 'LOCAL_DEVELOPMENT_AUTH'
    | 'test-verified-token';
  readonly actorId: string;
  readonly uid?: string;
  readonly email?: string;
  readonly emailVerified?: boolean;
  readonly displayName?: string;
  readonly role: UserRole;
  readonly organizationId: string;
  readonly allowedDivisions: readonly DivisionId[];
  readonly accountStatus: AccountStatus;
}

export interface ApiErrorEnvelope {
  readonly status: 'error' | 'invalid_request' | 'not_found' | 'unauthorized' | 'forbidden';
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly requestId: string;
    readonly details?: Record<string, string>;
  };
}

export interface BackendHealthPayload {
  readonly status: 'ok';
  readonly service: string;
  readonly phase: string;
  readonly timestamp: string;
  readonly environment: 'development' | 'production' | 'test';
  readonly organizationId: string;
  readonly capabilities: {
    readonly aiOrchestrationKeyPresent: boolean;
    readonly autonomousExecutionEnabled: boolean;
    readonly firestoreConfigured: boolean;
    readonly authProviderConfigured: boolean;
    readonly firebaseProjectIdConfigured: boolean;
    readonly localDevAuthEnabled: boolean;
    readonly authModeLabel: 'FIREBASE_AUTH' | 'LOCAL_DEVELOPMENT_AUTH' | 'UNCONFIGURED';
    readonly persistenceMode: 'browser-local-seed' | 'firestore';
  };
}

export interface IntelligenceRequestBody {
  readonly prompt: string;
  readonly requestType?: string;
  readonly divisionScope?: DivisionScope;
  readonly departmentId?: string;
}

export interface IntelligenceBoundaryResponse {
  readonly status: 'orchestration_disabled_phase_1';
  readonly requestId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly receivedPromptLength: number;
  readonly aiKeyConfigured: boolean;
  readonly approvalRequired: true;
  readonly message: string;
}
