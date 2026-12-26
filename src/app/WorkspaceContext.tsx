import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AgentProfile,
  ApprovalStatus,
  AuditEntry,
  DecisionRecord,
  Department,
  DepartmentId,
  DivisionId,
  DivisionScope,
  ExecutionTask,
  KnowledgeDoc,
  NavSectionId,
  StrategicGoal,
  TaskStatus,
  UserRole,
  VerificationStatus,
  WorkspaceState,
} from '../types/domain';
import { ROLE_PERMISSIONS, type RolePermissions } from '../config/permissions';
import { workspaceRepository } from '../services/demo/demoRepository';
import { formatTimestampGst, generateId, todayIsoDate } from '../utils/formatters';
import { useAuth } from './AuthContext';

interface WorkspaceContextValue {
  state: WorkspaceState;
  activeSection: NavSectionId;
  setActiveSection: (section: NavSectionId) => void;
  divisionScope: DivisionScope;
  setDivisionScope: (scope: DivisionScope) => void;
  allowedDivisions: readonly DivisionId[];
  selectedDepartmentId: DepartmentId | null;
  setSelectedDepartmentId: (id: DepartmentId | null) => void;
  permissions: RolePermissions;
  toastMessage: { id: number; text: string; tone: 'info' | 'success' | 'warn' } | null;
  dismissToast: () => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'warn') => void;

  updateAnnualTarget: (targetAed: number) => void;

  createTask: (
    task: Omit<ExecutionTask, 'id' | 'createdAt' | 'updatedAt' | 'isDemoData'>,
  ) => ExecutionTask | null;
  updateTask: (id: string, patch: Partial<ExecutionTask>) => void;
  updateTaskStatus: (id: string, status: TaskStatus) => void;
  verifyTask: (id: string, verificationStatus: VerificationStatus) => void;
  deleteTask: (id: string) => void;

  createAgent: (
    agent: Omit<AgentProfile, 'id' | 'lastConfiguredAt' | 'isDemoData'>,
  ) => AgentProfile | null;
  updateAgent: (id: string, patch: Partial<AgentProfile>) => void;
  deleteAgent: (id: string) => void;

  updateDepartment: (id: DepartmentId, patch: Partial<Department>) => void;

  createGoal: (goal: Omit<StrategicGoal, 'id' | 'isDemoData'>) => StrategicGoal | null;
  updateGoal: (id: string, patch: Partial<StrategicGoal>) => void;
  deleteGoal: (id: string) => void;

  addDecision: (
    decision: Omit<DecisionRecord, 'id' | 'decidedAt' | 'decidedBy' | 'status'>,
  ) => void;
  convertRecommendationToTask: (recommendationId: string) => ExecutionTask | null;

  reviewApproval: (id: string, status: ApprovalStatus, reviewNote: string) => void;

  createKnowledgeDoc: (doc: Omit<KnowledgeDoc, 'id' | 'updatedAt'>) => void;
  updateKnowledgeDoc: (id: string, patch: Partial<KnowledgeDoc>) => void;

  resetToSeedData: () => void;
  exportStateJson: () => string;
  importStateJson: (raw: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function makeAudit(
  state: WorkspaceState,
  division: DivisionId | 'shared',
  action: string,
  entityType: string,
  entityId: string,
  detail: string,
): AuditEntry {
  return {
    id: generateId('AUD'),
    timestamp: formatTimestampGst(),
    actor: state.profile.displayName,
    role: state.profile.currentRole,
    division,
    action,
    entityType,
    entityId,
    detail,
  };
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { verifiedIdentity } = useAuth();
  const [state, setState] = useState<WorkspaceState>(() => workspaceRepository.loadState());
  const [activeSection, setActiveSection] = useState<NavSectionId>('command-center');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<DepartmentId | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    id: number;
    text: string;
    tone: 'info' | 'success' | 'warn';
  } | null>(null);

  const allowedDivisions = useMemo<readonly DivisionId[]>(
    () => verifiedIdentity?.allowedDivisions ?? [],
    [verifiedIdentity?.allowedDivisions],
  );
  const canViewAllDivisions =
    allowedDivisions.includes('adziink') && allowedDivisions.includes('tamkin_express');

  useEffect(() => {
    workspaceRepository.saveState(state);
  }, [state]);

  useEffect(() => {
    if (!verifiedIdentity) return;
    setState((prev) => {
      const targetScope: DivisionScope =
        prev.profile.activeDivisionScope === 'all'
          ? canViewAllDivisions
            ? 'all'
            : (allowedDivisions[0] ?? 'adziink')
          : allowedDivisions.includes(prev.profile.activeDivisionScope)
            ? prev.profile.activeDivisionScope
            : (allowedDivisions[0] ?? 'adziink');

      const nextDisplayName = verifiedIdentity.displayName || prev.profile.displayName;
      if (
        prev.profile.currentRole === verifiedIdentity.role &&
        prev.profile.organizationId === verifiedIdentity.organizationId &&
        prev.profile.activeDivisionScope === targetScope &&
        prev.profile.displayName === nextDisplayName
      ) {
        return prev;
      }

      return {
        ...prev,
        profile: {
          ...prev.profile,
          organizationId: verifiedIdentity.organizationId,
          currentRole: verifiedIdentity.role,
          displayName: nextDisplayName,
          activeDivisionScope: targetScope,
        },
      };
    });
  }, [verifiedIdentity, allowedDivisions, canViewAllDivisions]);

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'warn' = 'info') => {
    const id = Date.now();
    setToastMessage({ id, text, tone });
    window.setTimeout(() => {
      setToastMessage((prev) => (prev && prev.id === id ? null : prev));
    }, 3400);
  }, []);

  const dismissToast = useCallback(() => setToastMessage(null), []);

  const authoritativeRole: UserRole = verifiedIdentity?.role ?? 'analyst';

  const permissions = useMemo<RolePermissions>(() => {
    const base = ROLE_PERMISSIONS[authoritativeRole] ?? ROLE_PERMISSIONS.analyst;
    return {
      ...base,
      canViewAllDivisions,
    };
  }, [authoritativeRole, canViewAllDivisions]);

  const divisionScope: DivisionScope =
    state.profile.activeDivisionScope === 'all'
      ? canViewAllDivisions
        ? 'all'
        : (allowedDivisions[0] ?? 'adziink')
      : allowedDivisions.includes(state.profile.activeDivisionScope)
        ? state.profile.activeDivisionScope
        : (allowedDivisions[0] ?? 'adziink');

  const setDivisionScope = useCallback(
    (scope: DivisionScope) => {
      if (scope === 'all' && !canViewAllDivisions) {
        showToast('Access to all divisions is restricted by your account claims.', 'warn');
        return;
      }
      if (scope !== 'all' && !allowedDivisions.includes(scope)) {
        showToast(`Access to division "${scope}" is restricted by your account claims.`, 'warn');
        return;
      }
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, activeDivisionScope: scope },
      }));
    },
    [allowedDivisions, canViewAllDivisions, showToast],
  );

  const updateAnnualTarget = useCallback(
    (targetAed: number) => {
      if (!permissions.canEditSettings || !Number.isFinite(targetAed) || targetAed < 10000) {
        showToast('Owner permission required to update annual target.', 'warn');
        return;
      }
      const rounded = Math.round(targetAed);
      const monthly = Math.round(rounded / 12);
      setState((prev) => {
        const entry = makeAudit(
          prev,
          'shared',
          'Annual Target Updated',
          'Goal',
          'GOL-ANNUAL',
          `Updated annual target to AED ${rounded.toLocaleString('en-AE')} (AED ${monthly.toLocaleString('en-AE')}/mo).`,
        );
        return {
          ...prev,
          profile: { ...prev.profile, annualRevenueTarget: rounded, monthlyRevenueTarget: monthly },
          goals: prev.goals.map((g) =>
            g.id === 'GOL-ANNUAL'
              ? { ...g, targetValue: rounded }
              : g.id === 'GOL-MONTHLY'
                ? { ...g, targetValue: monthly }
                : g,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Annual & monthly revenue targets updated.', 'success');
    },
    [permissions.canEditSettings, showToast],
  );

  const createTask = useCallback(
    (input: Omit<ExecutionTask, 'id' | 'createdAt' | 'updatedAt' | 'isDemoData'>) => {
      if (!permissions.canCreateTasks) {
        showToast('Current role has read-only access for tasks.', 'warn');
        return null;
      }
      const now = todayIsoDate();
      const newTask: ExecutionTask = {
        ...input,
        id: generateId('TSK'),
        createdAt: now,
        updatedAt: now,
        isDemoData: false,
      };
      setState((prev) => {
        const entry = makeAudit(
          prev,
          newTask.division,
          'Task Created',
          'Task',
          newTask.id,
          `Created "${newTask.title}" assigned to ${newTask.assigneeName}.`,
        );
        return {
          ...prev,
          tasks: [newTask, ...prev.tasks],
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Task ${newTask.id} created.`, 'success');
      return newTask;
    },
    [permissions.canCreateTasks, showToast],
  );

  const updateTask = useCallback(
    (id: string, patch: Partial<ExecutionTask>) => {
      if (!permissions.canCreateTasks) {
        showToast('Current role cannot modify tasks.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.tasks.find((t) => t.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          patch.division ?? target.division,
          'Task Updated',
          'Task',
          id,
          `Updated fields on "${target.title}".`,
        );
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === id ? { ...t, ...patch, updatedAt: todayIsoDate() } : t,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
    },
    [permissions.canCreateTasks, showToast],
  );

  const updateTaskStatus = useCallback(
    (id: string, status: TaskStatus) => {
      if (!permissions.canCreateTasks) {
        showToast('Current role cannot change task status.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.tasks.find((t) => t.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          target.division,
          'Task Status Changed',
          'Task',
          id,
          `"${target.title}" moved from ${target.status} to ${status}.`,
        );
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === id ? { ...t, status, updatedAt: todayIsoDate() } : t,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
    },
    [permissions.canCreateTasks, showToast],
  );

  const verifyTask = useCallback(
    (id: string, verificationStatus: VerificationStatus) => {
      if (!permissions.canVerifyTasks) {
        showToast('Verification requires Owner or Department Lead role.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.tasks.find((t) => t.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          target.division,
          'Task Verification Updated',
          'Task',
          id,
          `Set verification status to "${verificationStatus}" on "${target.title}".`,
        );
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === id
              ? {
                  ...t,
                  verificationStatus,
                  verifiedBy:
                    verificationStatus === 'verified' ? prev.profile.displayName : undefined,
                  updatedAt: todayIsoDate(),
                }
              : t,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Verification marked ${verificationStatus.replace('_', ' ')}.`, 'success');
    },
    [permissions.canVerifyTasks, showToast],
  );

  const deleteTask = useCallback(
    (id: string) => {
      if (!permissions.canCreateTasks) {
        showToast('Current role cannot delete tasks.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.tasks.find((t) => t.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          target.division,
          'Task Deleted',
          'Task',
          id,
          `Removed "${target.title}".`,
        );
        return {
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== id),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Task ${id} deleted.`, 'info');
    },
    [permissions.canCreateTasks, showToast],
  );

  const createAgent = useCallback(
    (input: Omit<AgentProfile, 'id' | 'lastConfiguredAt' | 'isDemoData'>) => {
      if (!permissions.canCreateAgents) {
        showToast('Owner role required to add workforce profiles.', 'warn');
        return null;
      }
      const agent: AgentProfile = {
        ...input,
        id: generateId(input.type === 'ai' ? 'agt-ai' : 'agt-hu'),
        lastConfiguredAt: todayIsoDate(),
        isDemoData: true,
      };
      setState((prev) => {
        const entry = makeAudit(
          prev,
          agent.division,
          'Workforce Profile Created',
          'Agent',
          agent.id,
          `Added "${agent.name}" to ${agent.departmentId}.`,
        );
        return {
          ...prev,
          agents: [agent, ...prev.agents],
          departments: prev.departments.map((d) =>
            d.id === agent.departmentId
              ? {
                  ...d,
                  configuredAgentCount:
                    agent.type === 'ai' ? d.configuredAgentCount + 1 : d.configuredAgentCount,
                  headcountHuman: agent.type === 'human' ? d.headcountHuman + 1 : d.headcountHuman,
                }
              : d,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Profile "${agent.name}" added.`, 'success');
      return agent;
    },
    [permissions.canCreateAgents, showToast],
  );

  const updateAgent = useCallback(
    (id: string, patch: Partial<AgentProfile>) => {
      if (!permissions.canCreateAgents) {
        showToast('Owner role required to modify agent configuration.', 'warn');
        return;
      }
      setState((prev) => {
        const existing = prev.agents.find((a) => a.id === id);
        if (!existing) return prev;
        const entry = makeAudit(
          prev,
          patch.division ?? existing.division,
          'Workforce Profile Updated',
          'Agent',
          id,
          `Updated configuration for "${existing.name}".`,
        );
        return {
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === id ? { ...a, ...patch, lastConfiguredAt: todayIsoDate() } : a,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Profile configuration saved.', 'success');
    },
    [permissions.canCreateAgents, showToast],
  );

  const deleteAgent = useCallback(
    (id: string) => {
      if (!permissions.canCreateAgents) {
        showToast('Owner role required to remove profiles.', 'warn');
        return;
      }
      setState((prev) => {
        const existing = prev.agents.find((a) => a.id === id);
        if (!existing) return prev;
        const entry = makeAudit(
          prev,
          existing.division,
          'Workforce Profile Removed',
          'Agent',
          id,
          `Removed "${existing.name}" from directory.`,
        );
        return {
          ...prev,
          agents: prev.agents.filter((a) => a.id !== id),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Profile removed.', 'info');
    },
    [permissions.canCreateAgents, showToast],
  );

  const updateDepartment = useCallback(
    (id: DepartmentId, patch: Partial<Department>) => {
      if (!permissions.canEditGoals) {
        showToast('Owner role required to edit department parameters.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.departments.find((d) => d.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          'shared',
          'Department Updated',
          'Department',
          id,
          `Updated parameters for ${target.name}.`,
        );
        return {
          ...prev,
          departments: prev.departments.map((d) => (d.id === id ? { ...d, ...patch } : d)),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Department updated.', 'success');
    },
    [permissions.canEditGoals, showToast],
  );

  const createGoal = useCallback(
    (input: Omit<StrategicGoal, 'id' | 'isDemoData'>) => {
      if (!permissions.canEditGoals) {
        showToast('Owner role required to create strategic goals.', 'warn');
        return null;
      }
      const goal: StrategicGoal = { ...input, id: generateId('GOL'), isDemoData: false };
      setState((prev) => {
        const entry = makeAudit(
          prev,
          goal.division,
          'Goal Created',
          'Goal',
          goal.id,
          `Added ${goal.horizon} goal "${goal.title}".`,
        );
        return {
          ...prev,
          goals: [goal, ...prev.goals],
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Goal "${goal.title}" added.`, 'success');
      return goal;
    },
    [permissions.canEditGoals, showToast],
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<StrategicGoal>) => {
      if (!permissions.canEditGoals) {
        showToast('Owner role required to modify goals.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.goals.find((g) => g.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          patch.division ?? target.division,
          'Goal Updated',
          'Goal',
          id,
          `Updated progress/status for "${target.title}".`,
        );
        return {
          ...prev,
          goals: prev.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Goal progress saved.', 'success');
    },
    [permissions.canEditGoals, showToast],
  );

  const deleteGoal = useCallback(
    (id: string) => {
      if (!permissions.canEditGoals || id === 'GOL-ANNUAL') {
        showToast('Primary annual target cannot be deleted.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.goals.find((g) => g.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          target.division,
          'Goal Deleted',
          'Goal',
          id,
          `Deleted goal "${target.title}".`,
        );
        return {
          ...prev,
          goals: prev.goals.filter((g) => g.id !== id),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Goal removed.', 'info');
    },
    [permissions.canEditGoals, showToast],
  );

  const addDecision = useCallback(
    (input: Omit<DecisionRecord, 'id' | 'decidedAt' | 'decidedBy' | 'status'>) => {
      if (!permissions.canCreateTasks) {
        showToast('Read-only role cannot log decisions.', 'warn');
        return;
      }
      const record: DecisionRecord = {
        ...input,
        id: generateId('DEC'),
        decidedAt: todayIsoDate(),
        decidedBy: state.profile.displayName,
        status: 'active',
      };
      setState((prev) => {
        const entry = makeAudit(
          prev,
          record.division,
          'Decision Logged',
          'Decision',
          record.id,
          `Logged executive decision "${record.title}".`,
        );
        return {
          ...prev,
          decisions: [record, ...prev.decisions],
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Decision ${record.id} recorded.`, 'success');
    },
    [permissions.canCreateTasks, showToast, state.profile.displayName],
  );

  const convertRecommendationToTask = useCallback(
    (recommendationId: string) => {
      if (!permissions.canCreateTasks) {
        showToast('Read-only role cannot convert recommendations.', 'warn');
        return null;
      }
      const rec = state.recommendations.find((r) => r.id === recommendationId);
      if (!rec) return null;
      if (rec.convertedTaskId) {
        showToast(`Already converted to ${rec.convertedTaskId}.`, 'info');
        return null;
      }
      const assignee =
        state.agents.find((a) => a.departmentId === rec.departmentId && a.type === 'human') ??
        state.agents.find((a) => a.departmentId === rec.departmentId) ??
        state.agents[0];
      const due = new Date();
      due.setDate(due.getDate() + 14);
      const newTask: ExecutionTask = {
        id: generateId('TSK'),
        title: rec.title,
        description: rec.rationale,
        division: rec.division,
        departmentId: rec.departmentId,
        assigneeId: assignee ? assignee.id : 'unassigned',
        assigneeName: assignee ? assignee.name : 'Unassigned',
        assigneeType: assignee ? assignee.type : 'human',
        priority: rec.priority,
        status: 'backlog',
        deadline: due.toISOString().slice(0, 10),
        expectedOutput: rec.suggestedOutput,
        dependencies: [],
        verificationStatus: 'pending',
        sourceRecommendationId: rec.id,
        createdAt: todayIsoDate(),
        updatedAt: todayIsoDate(),
        isDemoData: false,
      };
      setState((prev) => {
        const entry = makeAudit(
          prev,
          rec.division,
          'Recommendation Converted',
          'Task',
          newTask.id,
          `Converted recommendation ${rec.id} into task "${newTask.title}".`,
        );
        return {
          ...prev,
          tasks: [newTask, ...prev.tasks],
          recommendations: prev.recommendations.map((r) =>
            r.id === rec.id ? { ...r, status: 'converted', convertedTaskId: newTask.id } : r,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Converted to task ${newTask.id}.`, 'success');
      return newTask;
    },
    [permissions.canCreateTasks, showToast, state.agents, state.recommendations],
  );

  const reviewApproval = useCallback(
    (id: string, status: ApprovalStatus, reviewNote: string) => {
      if (!permissions.canApprove) {
        showToast('Only Owner / CEO can execute approvals.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.approvals.find((a) => a.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          target.division,
          status === 'approved' ? 'Approval Granted' : 'Approval Rejected',
          'Approval',
          id,
          `${status === 'approved' ? 'Approved' : 'Rejected'} "${target.title}". ${reviewNote}`.trim(),
        );
        const nextExecuted =
          status === 'approved'
            ? [
                {
                  id: generateId('EXE'),
                  title: `Approved: ${target.title}`,
                  division: target.division,
                  departmentId: target.departmentId,
                  executedBy: prev.profile.displayName,
                  executedType: 'human' as const,
                  executedAt: formatTimestampGst(),
                  outcome: reviewNote.trim() || 'Executive approval recorded (no external action triggered).',
                  linkedReferenceId: id,
                },
                ...prev.executedActions,
              ]
            : prev.executedActions;
        return {
          ...prev,
          approvals: prev.approvals.map((a) =>
            a.id === id
              ? {
                  ...a,
                  status,
                  reviewedBy: prev.profile.displayName,
                  reviewedAt: todayIsoDate(),
                  reviewNote: reviewNote.trim() || undefined,
                }
              : a,
          ),
          executedActions: nextExecuted,
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast(`Request ${id} marked ${status}.`, status === 'approved' ? 'success' : 'info');
    },
    [permissions.canApprove, showToast],
  );

  const createKnowledgeDoc = useCallback(
    (input: Omit<KnowledgeDoc, 'id' | 'updatedAt'>) => {
      if (!permissions.canCreateTasks) {
        showToast('Read-only role cannot add knowledge docs.', 'warn');
        return;
      }
      const doc: KnowledgeDoc = { ...input, id: generateId('DOC'), updatedAt: todayIsoDate() };
      setState((prev) => {
        const entry = makeAudit(
          prev,
          doc.division,
          'Knowledge Doc Added',
          'Knowledge',
          doc.id,
          `Added "${doc.title}".`,
        );
        return {
          ...prev,
          knowledgeDocs: [doc, ...prev.knowledgeDocs],
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Knowledge document saved.', 'success');
    },
    [permissions.canCreateTasks, showToast],
  );

  const updateKnowledgeDoc = useCallback(
    (id: string, patch: Partial<KnowledgeDoc>) => {
      if (!permissions.canCreateTasks) {
        showToast('Read-only role cannot edit knowledge docs.', 'warn');
        return;
      }
      setState((prev) => {
        const target = prev.knowledgeDocs.find((d) => d.id === id);
        if (!target) return prev;
        const entry = makeAudit(
          prev,
          patch.division ?? target.division,
          'Knowledge Doc Updated',
          'Knowledge',
          id,
          `Updated "${target.title}".`,
        );
        return {
          ...prev,
          knowledgeDocs: prev.knowledgeDocs.map((d) =>
            d.id === id ? { ...d, ...patch, updatedAt: todayIsoDate() } : d,
          ),
          auditLog: [entry, ...prev.auditLog].slice(0, 120),
        };
      });
      showToast('Knowledge document updated.', 'success');
    },
    [permissions.canCreateTasks, showToast],
  );

  const resetToSeedData = useCallback(() => {
    const fresh = workspaceRepository.resetSeedData();
    setState(fresh);
    showToast('DEMO dataset restored.', 'info');
  }, [showToast]);

  const exportStateJson = useCallback(() => workspaceRepository.exportSnapshot(state), [state]);

  const importStateJson = useCallback(
    (raw: string) => {
      const imported = workspaceRepository.importSnapshot(raw);
      setState(imported);
      showToast('Workspace snapshot imported.', 'success');
    },
    [showToast],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      state,
      activeSection,
      setActiveSection,
      divisionScope,
      setDivisionScope,
      allowedDivisions,
      selectedDepartmentId,
      setSelectedDepartmentId,
      permissions,
      toastMessage,
      dismissToast,
      showToast,
      updateAnnualTarget,
      createTask,
      updateTask,
      updateTaskStatus,
      verifyTask,
      deleteTask,
      createAgent,
      updateAgent,
      deleteAgent,
      updateDepartment,
      createGoal,
      updateGoal,
      deleteGoal,
      addDecision,
      convertRecommendationToTask,
      reviewApproval,
      createKnowledgeDoc,
      updateKnowledgeDoc,
      resetToSeedData,
      exportStateJson,
      importStateJson,
    }),
    [
      state,
      activeSection,
      divisionScope,
      setDivisionScope,
      allowedDivisions,
      selectedDepartmentId,
      permissions,
      toastMessage,
      dismissToast,
      showToast,
      updateAnnualTarget,
      createTask,
      updateTask,
      updateTaskStatus,
      verifyTask,
      deleteTask,
      createAgent,
      updateAgent,
      deleteAgent,
      updateDepartment,
      createGoal,
      updateGoal,
      deleteGoal,
      addDecision,
      convertRecommendationToTask,
      reviewApproval,
      createKnowledgeDoc,
      updateKnowledgeDoc,
      resetToSeedData,
      exportStateJson,
      importStateJson,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
