import type { DivisionScope } from '../../types/api';
import type { IntegrationAuthMethod } from './types';

export interface CredentialOwnership {
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly ownerRole: 'owner' | 'ceo' | 'system';
}

export interface CredentialMetadata {
  readonly credentialRefId: string;
  readonly providerId: string;
  readonly authMethod: IntegrationAuthMethod;
  readonly ownership: CredentialOwnership;
  readonly status: 'DISCONNECTED' | 'CONFIGURED_EXTERNAL_VAULT' | 'ROTATION_REQUIRED';
  readonly scopes: readonly string[];
  readonly supportsTokenRefresh: boolean;
  readonly expiresAt?: string;
  readonly lastRotatedAt?: string;
  /** Always false in Phase 8.5 — secret values never leave a server vault. */
  readonly secretExposed: false;
}

export interface CredentialRequirementDescriptor {
  readonly providerId: string;
  readonly authMethod: IntegrationAuthMethod;
  readonly supportsOAuth2: boolean;
  readonly supportsApiKey: boolean;
  readonly supportsTokenRefresh: boolean;
  readonly storageBoundary: 'SERVER_SIDE_SECRET_VAULT_ONLY';
  readonly frontendExposureAllowed: false;
  readonly viteEnvAllowed: false;
  readonly connected: false;
  readonly requiredConfigKeys: readonly string[];
}

/**
 * Abstraction boundary for future server-side secret vault / OAuth2 token store.
 * Intentionally omits any method that returns raw tokens, passwords, private keys,
 * or API keys to callers outside a dedicated server transport adapter.
 */
export interface IntegrationCredentialProvider {
  readonly mode: 'DISCONNECTED_SANDBOX' | 'SECRET_VAULT';
  hasCredential(
    providerId: string,
    ownership: Pick<CredentialOwnership, 'organizationId' | 'divisionScope'>,
  ): Promise<boolean>;
  getCredentialMetadata(
    providerId: string,
    ownership: Pick<CredentialOwnership, 'organizationId' | 'divisionScope'>,
  ): Promise<CredentialMetadata | null>;
  describeRequiredAuth(
    providerId: string,
    authMethod: IntegrationAuthMethod,
    requiredConfigKeys: readonly string[],
  ): CredentialRequirementDescriptor;
  /** Placeholder contract for future OAuth2 refresh / vault rotation flows. */
  rotateReference(
    providerId: string,
    ownership: CredentialOwnership,
  ): Promise<{ rotated: false; reason: string }>;
}

const SECRET_KEY_PATTERN =
  /(secret|token|password|passwd|apikey|api_key|privatekey|private_key|oauth|authcode|auth_code|authorization|cookie|credential|iban|signature|bearer|jwt|service_account)/i;

/**
 * Recursively strips and redacts any secret-bearing fields before logging,
 * persisting metadata, or returning sanitized payload previews.
 */
export function redactCredentialFields(
  input: Readonly<Record<string, unknown>>,
  maxDepth = 2,
): Record<string, string | number | boolean> {
  const output: Record<string, string | number | boolean> = {};
  const entries = Object.entries(input).slice(0, 24);

  for (const [rawKey, rawVal] of entries) {
    const key = rawKey.trim().slice(0, 64);
    if (!key) continue;

    if (SECRET_KEY_PATTERN.test(key)) {
      output[key] = '[REDACTED]';
      continue;
    }

    if (typeof rawVal === 'string') {
      const scrubbed = rawVal
        .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
        .replace(/gsk_[a-zA-Z0-9_-]{8,}/g, '[REDACTED_KEY]')
        .replace(/sk-[a-zA-Z0-9_-]{12,}/g, '[REDACTED_KEY]')
        .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
        .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]')
        .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 [REDACTED]')
        .replace(/([?&](?:token|api_key|apiKey|secret|code|password)=)[^&\s]+/gi, '$1[REDACTED]');
      output[key] = scrubbed.length > 200 ? `${scrubbed.slice(0, 200)}…` : scrubbed;
    } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      output[key] = rawVal;
    } else if (typeof rawVal === 'boolean') {
      output[key] = rawVal;
    } else if (Array.isArray(rawVal)) {
      output[key] = `[array:${rawVal.length}]`;
    } else if (rawVal && typeof rawVal === 'object' && maxDepth > 0) {
      output[key] = `[object:${Object.keys(rawVal as Record<string, unknown>).length} keys]`;
    } else if (rawVal !== null && rawVal !== undefined) {
      output[key] = String(rawVal).slice(0, 80);
    }
  }

  return output;
}

/**
 * Safe Phase 8.5 credential provider implementation.
 * Always reports credentials as disconnected, never stores secrets, and never
 * reads VITE_* client environment variables.
 */
export class DisconnectedCredentialProvider implements IntegrationCredentialProvider {
  readonly mode = 'DISCONNECTED_SANDBOX' as const;

  async hasCredential(
    _providerId: string,
    _ownership: Pick<CredentialOwnership, 'organizationId' | 'divisionScope'>,
  ): Promise<boolean> {
    return false;
  }

  async getCredentialMetadata(
    _providerId: string,
    _ownership: Pick<CredentialOwnership, 'organizationId' | 'divisionScope'>,
  ): Promise<CredentialMetadata | null> {
    return null;
  }

  describeRequiredAuth(
    providerId: string,
    authMethod: IntegrationAuthMethod,
    requiredConfigKeys: readonly string[],
  ): CredentialRequirementDescriptor {
    return {
      providerId,
      authMethod,
      supportsOAuth2: authMethod === 'oauth2',
      supportsApiKey: authMethod === 'api_key',
      supportsTokenRefresh: authMethod === 'oauth2',
      storageBoundary: 'SERVER_SIDE_SECRET_VAULT_ONLY',
      frontendExposureAllowed: false,
      viteEnvAllowed: false,
      connected: false,
      requiredConfigKeys: requiredConfigKeys.filter((k) => !k.startsWith('VITE_')),
    };
  }

  async rotateReference(
    _providerId: string,
    _ownership: CredentialOwnership,
  ): Promise<{ rotated: false; reason: string }> {
    return {
      rotated: false,
      reason: 'Credential vault is intentionally disconnected in Phase 8.5.',
    };
  }
}
