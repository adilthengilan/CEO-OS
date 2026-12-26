import { APP_CONFIG } from '../../config/appConfig';
import type { WorkspaceState } from '../../types/domain';
import { createInitialSeedState } from './demoData';

/**
 * Storage Repository Interface (Demo vs Future Production Isolation)
 *
 * All local DEMO persistence is isolated inside `src/services/demo/`.
 * Replace this implementation with a Firestore / REST API repository in Phase 3+
 * without changing feature views.
 */
export interface WorkspaceRepository {
  loadState(): WorkspaceState;
  saveState(state: WorkspaceState): void;
  resetSeedData(): WorkspaceState;
  exportSnapshot(state: WorkspaceState): string;
  importSnapshot(rawJson: string): WorkspaceState;
}

function normalizeOrganization(state: WorkspaceState): WorkspaceState {
  if (state.profile.organizationId) return state;
  return {
    ...state,
    profile: {
      ...state.profile,
      organizationId: APP_CONFIG.organizationId,
    },
  };
}

function isValidWorkspaceState(data: unknown): data is WorkspaceState {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<WorkspaceState>;
  return (
    typeof candidate.version === 'number' &&
    typeof candidate.profile === 'object' &&
    candidate.profile !== null &&
    Array.isArray(candidate.departments) &&
    Array.isArray(candidate.agents) &&
    Array.isArray(candidate.tasks) &&
    Array.isArray(candidate.goals)
  );
}

export class LocalDemoRepository implements WorkspaceRepository {
  loadState(): WorkspaceState {
    try {
      const raw = window.localStorage.getItem(APP_CONFIG.storageKey);
      if (!raw) {
        const seed = normalizeOrganization(createInitialSeedState());
        this.saveState(seed);
        return seed;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isValidWorkspaceState(parsed) || parsed.version !== APP_CONFIG.schemaVersion) {
        const seed = normalizeOrganization(createInitialSeedState());
        this.saveState(seed);
        return seed;
      }
      return normalizeOrganization(parsed);
    } catch {
      return normalizeOrganization(createInitialSeedState());
    }
  }

  saveState(state: WorkspaceState): void {
    try {
      window.localStorage.setItem(APP_CONFIG.storageKey, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to persist CEO OS demo state:', err);
    }
  }

  resetSeedData(): WorkspaceState {
    const fresh = normalizeOrganization(createInitialSeedState());
    this.saveState(fresh);
    return fresh;
  }

  exportSnapshot(state: WorkspaceState): string {
    return JSON.stringify(state, null, 2);
  }

  importSnapshot(rawJson: string): WorkspaceState {
    const parsed: unknown = JSON.parse(rawJson);
    if (!isValidWorkspaceState(parsed)) {
      throw new Error('Invalid CEO OS snapshot format.');
    }
    const normalized = normalizeOrganization(parsed);
    this.saveState(normalized);
    return normalized;
  }
}

export const workspaceRepository: WorkspaceRepository = new LocalDemoRepository();
