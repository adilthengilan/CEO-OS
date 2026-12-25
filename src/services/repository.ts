import type {
  BackendHealthStatus,
  IntelligenceRequestResponse,
  UserRole,
  WorkspaceState,
} from '../types/domain';
import { createInitialSeedState, SEED_STATE_VERSION, SEED_STORAGE_KEY } from '../data/seedData';

/**
 * Storage Repository Interface
 *
 * Phase 1 uses browser localStorage with development seed data because Firebase
 * setup was declined. Replace `LocalStorageRepository` with a Firestore-backed
 * implementation when cloud persistence is provisioned in Phase 2.
 */
export interface WorkspaceRepository {
  loadState(): WorkspaceState;
  saveState(state: WorkspaceState): void;
  resetSeedData(): WorkspaceState;
  exportSnapshot(state: WorkspaceState): string;
  importSnapshot(rawJson: string): WorkspaceState;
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

export class LocalStorageRepository implements WorkspaceRepository {
  loadState(): WorkspaceState {
    try {
      const raw = window.localStorage.getItem(SEED_STORAGE_KEY);
      if (!raw) {
        const seed = createInitialSeedState();
        this.saveState(seed);
        return seed;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isValidWorkspaceState(parsed) || parsed.version !== SEED_STATE_VERSION) {
        const seed = createInitialSeedState();
        this.saveState(seed);
        return seed;
      }
      return parsed;
    } catch {
      return createInitialSeedState();
    }
  }

  saveState(state: WorkspaceState): void {
    try {
      window.localStorage.setItem(SEED_STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to persist CEO OS state to localStorage:', err);
    }
  }

  resetSeedData(): WorkspaceState {
    const fresh = createInitialSeedState();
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
    this.saveState(parsed);
    return parsed;
  }
}

export const workspaceRepository: WorkspaceRepository = new LocalStorageRepository();

/**
 * RBAC Permission Matrix (Phase 1 Local Preview)
 * Mirrors planned backend enforcement for future Firebase Auth custom claims / Firestore rules.
 */
export interface RolePermissions {
  label: string;
  description: string;
  canApprove: boolean;
  canCreateAgents: boolean;
  canEditGoals: boolean;
  canCreateTasks: boolean;
  canVerifyTasks: boolean;
  canEditSettings: boolean;
}

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  owner: {
    label: 'Owner / CEO',
    description: 'Full executive governance across approvals, targets, agents, tasks, and workspace configuration.',
    canApprove: true,
    canCreateAgents: true,
    canEditGoals: true,
    canCreateTasks: true,
    canVerifyTasks: true,
    canEditSettings: true,
  },
  department_lead: {
    label: 'Department Lead',
    description: 'Can create/update execution tasks, verify department deliverables, and edit operational notes. Strategic approvals restricted.',
    canApprove: false,
    canCreateAgents: false,
    canEditGoals: false,
    canCreateTasks: true,
    canVerifyTasks: true,
    canEditSettings: false,
  },
  analyst: {
    label: 'Executive Analyst',
    description: 'Read-only access across command center, goals, departments, tasks, and audit trails.',
    canApprove: false,
    canCreateAgents: false,
    canEditGoals: false,
    canCreateTasks: false,
    canVerifyTasks: false,
    canEditSettings: false,
  },
};

/**
 * Backend API client targeting the Node.js Express server boundary.
 * Never holds or exposes API secrets in frontend code.
 */
export async function fetchBackendHealth(): Promise<BackendHealthStatus> {
  const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Health check returned HTTP ${res.status}`);
  }
  return (await res.json()) as BackendHealthStatus;
}

export async function submitIntelligenceRequest(
  prompt: string,
): Promise<IntelligenceRequestResponse> {
  const res = await fetch('/api/intelligence/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ prompt }),
  });
  const payload = (await res.json()) as IntelligenceRequestResponse;
  return payload;
}
