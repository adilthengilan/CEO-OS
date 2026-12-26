import type { DivisionScope } from '../../types/api';
import type {
  IntegrationCapability,
  IntegrationCategory,
  IntegrationOperation,
  IntegrationProvider,
} from './types';

function matchesScope(
  supportedDivisions: readonly string[],
  divisionScope: DivisionScope,
): boolean {
  if (divisionScope === 'all') return true;
  return supportedDivisions.includes(divisionScope);
}

/**
 * Dependency-injection registry for integration provider adapters.
 * Supports registration, lookup, category grouping, capability discovery,
 * and division-scoped filtering.
 */
export class IntegrationRegistry {
  private readonly providers = new Map<string, IntegrationProvider>();

  register(provider: IntegrationProvider): void {
    const id = provider.metadata.providerId.trim();
    if (!id) {
      throw new Error('Integration provider must define a non-empty providerId.');
    }
    this.providers.set(id, provider);
  }

  has(providerId: string): boolean {
    return this.providers.has(providerId);
  }

  get(providerId: string): IntegrationProvider | undefined {
    return this.providers.get(providerId);
  }

  list(divisionScope: DivisionScope = 'all'): readonly IntegrationProvider[] {
    return Array.from(this.providers.values()).filter((provider) =>
      matchesScope(provider.metadata.supportedDivisions, divisionScope),
    );
  }

  listByCategory(
    category: IntegrationCategory,
    divisionScope: DivisionScope = 'all',
  ): readonly IntegrationProvider[] {
    return this.list(divisionScope).filter((provider) => provider.metadata.category === category);
  }

  findByCapability(
    operation: IntegrationOperation,
    divisionScope: DivisionScope = 'all',
  ): readonly IntegrationProvider[] {
    return this.list(divisionScope).filter((provider) =>
      provider
        .getCapabilities(divisionScope)
        .some((capability) => capability.operation === operation),
    );
  }

  getCapabilities(
    providerId: string,
    divisionScope: DivisionScope = 'all',
  ): readonly IntegrationCapability[] {
    const provider = this.providers.get(providerId);
    if (!provider) return [];
    return provider.getCapabilities(divisionScope);
  }

  size(): number {
    return this.providers.size;
  }
}
