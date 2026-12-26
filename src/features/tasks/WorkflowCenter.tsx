import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GitBranch,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  EmptyState,
  FieldLabel,
  inputClassName,
  Surface,
} from '../../components/ui/Primitives';
import {
  createManualWorkflow,
  fetchPendingApprovals,
  fetchWorkflowAnalytics,
  fetchWorkflowDependencies,
  fetchWorkflowProgress,
  fetchWorkflows,
  fetchWorkflowTemplates,
  generateWorkflow,
  patchWorkflow,
  workflowLifecycleAction,
  type DependencyGraphReport,
  type WorkflowAnalyticsSummary,
  type WorkflowPriority,
  type WorkflowProgressReport,
  type WorkflowRecord,
  type WorkflowSourceType,
  type WorkflowState,
  type WorkflowTaskDraft,
  type WorkflowTaskStatus,
  type WorkflowTemplate,
} from '../../services/api/workflowApi';
import type { Department, DivisionAssignment, DivisionFilterScope } from '../../../shared/domain/models';

type SubTab = 'workflows' | 'approvals' | 'templates' | 'generate';

function stateBadgeClass(status: WorkflowState): string {
  switch (status) {
    case 'APPROVED':
      return 'bg-[#1456FF]/15 text-[#8AB0FF] border-[#1456FF]/35';
    case 'PENDING_APPROVAL':
      return 'bg-amber-500/12 text-amber-300 border-amber-500/30';
    case 'BLOCKED':
      return 'bg-rose-500/12 text-rose-300 border-rose-500/30';
    case 'COMPLETED':
      return 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30';
    case 'IN_PROGRESS':
      return 'bg-cyan-500/12 text-cyan-300 border-cyan-500/30';
    case 'REJECTED':
    case 'CANCELLED':
      return 'bg-slate-800 text-slate-400 border-white/[0.08]';
    default:
      return 'bg-slate-800/80 text-slate-300 border-white/[0.1]';
  }
}

function formatDivision(div: DivisionAssignment | DivisionFilterScope): string {
  if (div === 'adziink') return 'Adziink';
  if (div === 'tamkin_express') return 'Tamkin Express';
  if (div === 'shared') return 'Shared';
  return 'All Divisions';
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function WorkflowCenter({ divisionScope }: { divisionScope: DivisionFilterScope }) {
  const [subTab, setSubTab] = useState<SubTab>('workflows');
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<WorkflowRecord[]>([]);
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [analytics, setAnalytics] = useState<WorkflowAnalyticsSummary | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [progress, setProgress] = useState<WorkflowProgressReport | null>(null);
  const [dependencies, setDependencies] = useState<DependencyGraphReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reviewComment, setReviewComment] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState<'ALL' | WorkflowState>('ALL');

  // Task inline editing
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskOwner, setEditTaskOwner] = useState('');
  const [editTaskStatus, setEditTaskStatus] = useState<WorkflowTaskStatus>('draft');
  const [editTaskDue, setEditTaskDue] = useState('');

  // Manual creation / AI generation state
  const [genMode, setGenMode] = useState<'ai' | 'manual'>('ai');
  const [genSourceType, setGenSourceType] = useState<WorkflowSourceType>('ceo_intelligence');
  const [genAgentId, setGenAgentId] = useState('ai-cfo');
  const [genPrompt, setGenPrompt] = useState('');
  const [genTitle, setGenTitle] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualDept, setManualDept] = useState<Department['key'] | 'company'>('operations');
  const [manualPriority, setManualPriority] = useState<WorkflowPriority>('high');
  const [manualTaskTitle, setManualTaskTitle] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wfList, pending, tplList, stats] = await Promise.all([
        fetchWorkflows(divisionScope),
        fetchPendingApprovals(divisionScope),
        fetchWorkflowTemplates(divisionScope),
        fetchWorkflowAnalytics(divisionScope),
      ]);
      setWorkflows(wfList);
      setPendingApprovals(pending);
      setTemplates(tplList);
      setAnalytics(stats);
      setSelectedId((prev) =>
        prev && wfList.some((w) => w.workflowId === prev) ? prev : (wfList[0]?.workflowId ?? null),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load Workflow Center.');
    } finally {
      setLoading(false);
    }
  }, [divisionScope]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedId) {
      setProgress(null);
      setDependencies(null);
      return;
    }
    let active = true;
    Promise.all([
      fetchWorkflowProgress(selectedId, divisionScope),
      fetchWorkflowDependencies(selectedId, divisionScope),
    ])
      .then(([prog, dep]) => {
        if (!active) return;
        setProgress(prog);
        setDependencies(dep);
      })
      .catch(() => {
        if (!active) return;
        setProgress(null);
        setDependencies(null);
      });
    return () => {
      active = false;
    };
  }, [selectedId, divisionScope, workflows]);

  const filteredWorkflows = useMemo(() => {
    if (statusFilter === 'ALL') return workflows;
    return workflows.filter((w) => w.status === statusFilter);
  }, [workflows, statusFilter]);

  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.workflowId === selectedId) ?? null,
    [workflows, selectedId],
  );

  const blockedWorkflows = useMemo(
    () => workflows.filter((w) => w.status === 'BLOCKED'),
    [workflows],
  );

  const showNotice = (msg: string) => {
    setNotice(msg);
    setError(null);
  };

  const handleLifecycle = async (
    workflowId: string,
    action: 'submit' | 'approve' | 'reject' | 'request-changes' | 'cancel',
  ) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await workflowLifecycleAction(
        workflowId,
        action,
        divisionScope,
        reviewComment.trim() || undefined,
      );
      setReviewComment('');
      showNotice(
        `Workflow "${updated.title}" moved to ${updated.status} (DEMO_WORKFLOW · NOT_EXECUTED).`,
      );
      await loadAll();
      setSelectedId(updated.workflowId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `Failed to ${action} workflow.`);
    } finally {
      setBusy(false);
    }
  };

  const handleStatePatch = async (workflowId: string, nextState: WorkflowState) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await patchWorkflow(workflowId, { status: nextState }, divisionScope);
      showNotice(`Demo workflow status updated to ${updated.status} (NOT_EXECUTED).`);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusy(false);
    }
  };

  const startEditTask = (task: WorkflowTaskDraft) => {
    setEditingTaskId(task.taskId);
    setEditTaskTitle(task.title);
    setEditTaskOwner(task.proposedAssigneeLabel);
    setEditTaskStatus(task.status);
    setEditTaskDue(task.proposedDueDate);
  };

  const saveEditTask = async () => {
    if (!selectedWorkflow || !editingTaskId) return;
    setBusy(true);
    setError(null);
    try {
      const nextTasks = selectedWorkflow.tasks.map((t) =>
        t.taskId === editingTaskId
          ? {
              ...t,
              title: editTaskTitle.trim() || t.title,
              proposedAssigneeLabel: editTaskOwner.trim() || t.proposedAssigneeLabel,
              status: editTaskStatus,
              proposedDueDate: editTaskDue || t.proposedDueDate,
            }
          : t,
      );
      await patchWorkflow(selectedWorkflow.workflowId, { tasks: nextTasks }, divisionScope);
      setEditingTaskId(null);
      showNotice('Draft task updated in demo workflow repository (operational tasks untouched).');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save draft task.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateFromTemplate = async (tpl: WorkflowTemplate) => {
    setBusy(true);
    setError(null);
    try {
      const created = await generateWorkflow({
        sourceType: 'template',
        templateId: tpl.templateId,
        divisionScope,
      });
      showNotice(`Created DRAFT workflow "${created.title}" from DEMO template.`);
      await loadAll();
      setSelectedId(created.workflowId);
      setSubTab('workflows');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate workflow from template.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await generateWorkflow({
        sourceType: genSourceType,
        divisionScope,
        agentId: genSourceType === 'executive_agent' ? genAgentId : undefined,
        prompt: genPrompt.trim() || undefined,
        titleOverride: genTitle.trim() || undefined,
      });
      setGenPrompt('');
      setGenTitle('');
      showNotice(`Generated DRAFT workflow "${created.title}" (human review required).`);
      await loadAll();
      setSelectedId(created.workflowId);
      setSubTab('workflows');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'AI workflow generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTitle.trim()) {
      setError('Enter a workflow title.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createManualWorkflow({
        title: genTitle.trim(),
        description: manualDesc.trim() || 'Manual CEO planning workflow draft.',
        objective: manualDesc.trim() || genTitle.trim(),
        divisionId: divisionScope === 'all' ? 'shared' : divisionScope,
        department: manualDept,
        priority: manualPriority,
        tasks: manualTaskTitle.trim()
          ? [
              {
                title: manualTaskTitle.trim(),
                departmentId: manualDept === 'company' ? 'operations' : manualDept,
                priority: manualPriority,
                estimatedEffort: '4h',
              },
            ]
          : [],
      });
      setGenTitle('');
      setManualDesc('');
      setManualTaskTitle('');
      showNotice(`Created manual DRAFT workflow "${created.title}".`);
      await loadAll();
      setSelectedId(created.workflowId);
      setSubTab('workflows');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create workflow.');
    } finally {
      setBusy(false);
    }
  };

  const taskById = useMemo(() => {
    const map = new Map<string, WorkflowTaskDraft>();
    for (const t of selectedWorkflow?.tasks ?? []) {
      map.set(t.taskId, t);
    }
    return map;
  }, [selectedWorkflow]);

  return (
    <div className="space-y-6">
      {/* Safety & Demo Banner */}
      <Surface className="p-3.5 border-[#1456FF]/30 bg-[#1456FF]/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-200">
          <ShieldAlert className="w-4 h-4 text-[#5B8CFF] shrink-0" />
          <span>
            <strong className="font-semibold text-white">DEMO_WORKFLOW · Planning Only:</strong>{' '}
            Approvals approve workflow plans only. Draft tasks are isolated from Phase 3 operational
            tasks.
          </span>
        </div>
        <span className="font-mono text-[11px] text-amber-300/90">
          executionEnabled: false · NOT_EXECUTED
        </span>
      </Surface>

      {/* Blocked Alerts */}
      {blockedWorkflows.length > 0 && (
        <Surface className="p-3.5 border-rose-500/35 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong>{blockedWorkflows.length} blocked demo workflow(s):</strong>{' '}
              {blockedWorkflows.map((w) => w.title).join(', ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubTab('workflows');
              setSelectedId(blockedWorkflows[0].workflowId);
            }}
            className="underline text-rose-100 hover:text-white cursor-pointer"
          >
            Inspect blocker
          </button>
        </Surface>
      )}

      {/* Analytics Summary Strip (Clearly DEMO/Simulated) */}
      {analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Surface className="p-3.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Total Workflows</p>
            <p className="mt-1 text-lg font-semibold text-white font-mono">
              {analytics.totalWorkflows}
            </p>
            <p className="text-[10px] text-slate-500">DEMO Simulated</p>
          </Surface>
          <Surface className="p-3.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Draft</p>
            <p className="mt-1 text-lg font-semibold text-slate-200 font-mono">
              {analytics.draftWorkflows}
            </p>
            <p className="text-[10px] text-slate-500">Awaiting submit</p>
          </Surface>
          <Surface className="p-3.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Pending Approval</p>
            <p className="mt-1 text-lg font-semibold text-amber-300 font-mono">
              {analytics.pendingApprovals}
            </p>
            <p className="text-[10px] text-slate-500">Human review queue</p>
          </Surface>
          <Surface className="p-3.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Approved Plans</p>
            <p className="mt-1 text-lg font-semibold text-[#5B8CFF] font-mono">
              {analytics.approvedPlans}
            </p>
            <p className="text-[10px] text-slate-500">Plan only</p>
          </Surface>
          <Surface className="p-3.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Blocked / Overdue</p>
            <p className="mt-1 text-lg font-semibold text-rose-400 font-mono">
              {analytics.blockedWorkflows} / {analytics.overduePlannedMilestones}
            </p>
            <p className="text-[10px] text-slate-500">Workflow / Milestones</p>
          </Surface>
          <Surface className="p-3.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Avg Duration</p>
            <p className="mt-1 text-lg font-semibold text-emerald-400 font-mono">
              {analytics.averagePlannedDurationDays}d
            </p>
            <p className="text-[10px] text-slate-500">
              {analytics.completedDemoWorkflows} completed demo
            </p>
          </Surface>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07]">
          {(
            [
              ['workflows', 'Workflows', Layers],
              ['approvals', `Pending Approvals (${pendingApprovals.length})`, ClipboardCheck],
              ['templates', `Templates (${templates.length})`, GitBranch],
              ['generate', 'Create / Generate', Sparkles],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                subTab === key
                  ? 'bg-[#181F2C] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <span className="text-[11px] text-slate-500">
          Review Policy: <span className="font-mono text-slate-300">CEO Demo Preview (Local Only)</span>
        </span>
      </div>

      {error && (
        <Surface className="p-3 border-rose-500/35 bg-rose-500/10 text-xs text-rose-200 flex items-center gap-2">
          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </Surface>
      )}
      {notice && (
        <Surface className="p-3 border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </Surface>
      )}

      {loading ? (
        <Surface className="p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#5B8CFF]" />
          <span>Loading Workflow Center...</span>
        </Surface>
      ) : subTab === 'workflows' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Workflow List */}
            <div className="xl:col-span-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Workflow Queue ({filteredWorkflows.length})
                </h3>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | WorkflowState)}
                  className={`${inputClassName} w-40 py-1 text-xs`}
                >
                  <option value="ALL">All States</option>
                  {(
                    [
                      'DRAFT',
                      'PENDING_APPROVAL',
                      'APPROVED',
                      'IN_PROGRESS',
                      'BLOCKED',
                      'COMPLETED',
                      'REJECTED',
                      'CANCELLED',
                    ] as const
                  ).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {filteredWorkflows.length === 0 ? (
                <EmptyState
                  title="No workflows in this scope"
                  description="Generate a workflow from a template or AI recommendation."
                />
              ) : (
                <div className="space-y-2.5">
                  {filteredWorkflows.map((wf) => {
                    const active = wf.workflowId === selectedId;
                    const done = wf.tasks.filter((t) => t.status === 'completed_demo').length;
                    const pct =
                      wf.tasks.length > 0 ? Math.round((done / wf.tasks.length) * 100) : 0;
                    return (
                      <button
                        key={wf.workflowId}
                        type="button"
                        onClick={() => setSelectedId(wf.workflowId)}
                        className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                          active
                            ? 'bg-[#1456FF]/[0.08] border-[#1456FF]/60'
                            : 'bg-[#131822] border-white/[0.07] hover:border-white/[0.15]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100 leading-snug">
                            {wf.title}
                          </span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${stateBadgeClass(wf.status)}`}
                          >
                            {wf.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {formatDivision(wf.divisionId)} · {wf.tasks.length} draft tasks
                          </span>
                          <span className="font-mono text-slate-300">{pct}%</span>
                        </div>
                        <div className="h-1 w-full bg-[#0B0E14] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#1456FF] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Workflow Detail */}
            <div className="xl:col-span-8 space-y-4">
              {selectedWorkflow ? (
                <Surface className="p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/[0.06]">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-white">
                          {selectedWorkflow.title}
                        </h2>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded border ${stateBadgeClass(selectedWorkflow.status)}`}
                        >
                          {selectedWorkflow.status}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-white/[0.06]">
                          {selectedWorkflow.dataOrigin}
                        </span>
                        {selectedWorkflow.sourceAiMode && (
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                              selectedWorkflow.sourceAiMode === 'LIVE_AI'
                                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                                : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                            }`}
                          >
                            {selectedWorkflow.sourceAiMode}
                            {selectedWorkflow.sourceAiModel
                              ? ` · ${selectedWorkflow.sourceAiModel}`
                              : ''}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">
                        {formatDivision(selectedWorkflow.divisionId)} · Source:{' '}
                        <span className="font-mono">{selectedWorkflow.sourceType}</span> · Owner:{' '}
                        {selectedWorkflow.proposedOwner} · Window:{' '}
                        <span className="font-mono">
                          {selectedWorkflow.proposedStartDate} → {selectedWorkflow.proposedDueDate}
                        </span>
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-amber-300/90 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded">
                      NOT_EXECUTED
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Objective
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {selectedWorkflow.objective}
                    </p>
                  </div>

                  {/* Lifecycle Controls */}
                  <div className="p-3.5 rounded-md bg-[#0B0E14] border border-white/[0.06] space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedWorkflow.status === 'DRAFT' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleLifecycle(selectedWorkflow.workflowId, 'submit')}
                          className={buttonPrimaryClassName}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Submit for Approval</span>
                        </button>
                      )}
                      {selectedWorkflow.status === 'PENDING_APPROVAL' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleLifecycle(selectedWorkflow.workflowId, 'approve')}
                            className={buttonPrimaryClassName}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve Plan (Demo)</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleLifecycle(selectedWorkflow.workflowId, 'request-changes')
                            }
                            className={buttonSecondaryClassName}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Request Changes</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleLifecycle(selectedWorkflow.workflowId, 'reject')}
                            className="px-3 py-1.5 rounded-md text-xs font-medium bg-rose-500/15 border border-rose-500/35 text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {selectedWorkflow.status === 'APPROVED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleStatePatch(selectedWorkflow.workflowId, 'IN_PROGRESS')
                          }
                          className={buttonSecondaryClassName}
                        >
                          Move to IN_PROGRESS (Demo)
                        </button>
                      )}
                      {selectedWorkflow.status === 'IN_PROGRESS' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStatePatch(selectedWorkflow.workflowId, 'BLOCKED')}
                            className={buttonSecondaryClassName}
                          >
                            Flag Blocked
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleStatePatch(selectedWorkflow.workflowId, 'COMPLETED')
                            }
                            className={buttonPrimaryClassName}
                          >
                            Mark Completed (Demo)
                          </button>
                        </>
                      )}
                      {selectedWorkflow.status === 'BLOCKED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleStatePatch(selectedWorkflow.workflowId, 'IN_PROGRESS')
                          }
                          className={buttonSecondaryClassName}
                        >
                          Resume IN_PROGRESS (Demo)
                        </button>
                      )}
                      {!['COMPLETED', 'CANCELLED'].includes(selectedWorkflow.status) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleLifecycle(selectedWorkflow.workflowId, 'cancel')}
                          className="text-xs text-slate-400 hover:text-rose-300 px-2 py-1 cursor-pointer"
                        >
                          Cancel Workflow
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Optional review comment (not logged in raw audit metadata)..."
                      className={`${inputClassName} text-xs py-1.5`}
                    />
                  </div>

                  {/* Progress Summary */}
                  {progress && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-2.5 rounded bg-[#0B0E14] border border-white/[0.06]">
                        <span className="text-slate-500">Draft Completion</span>
                        <p className="font-mono text-white font-semibold mt-0.5">
                          {progress.completionPct}% ({progress.completedDraftTasks}/
                          {progress.totalTasks})
                        </p>
                      </div>
                      <div className="p-2.5 rounded bg-[#0B0E14] border border-white/[0.06]">
                        <span className="text-slate-500">Blocked Drafts</span>
                        <p className="font-mono text-rose-300 font-semibold mt-0.5">
                          {progress.blockedTaskIds.length}
                        </p>
                      </div>
                      <div className="p-2.5 rounded bg-[#0B0E14] border border-white/[0.06]">
                        <span className="text-slate-500">Planned Milestones</span>
                        <p className="font-mono text-slate-200 font-semibold mt-0.5">
                          {progress.totalMilestones} ({progress.overduePlannedMilestones} overdue)
                        </p>
                      </div>
                      <div className="p-2.5 rounded bg-[#0B0E14] border border-white/[0.06]">
                        <span className="text-slate-500">Planned Duration</span>
                        <p className="font-mono text-slate-200 font-semibold mt-0.5">
                          {progress.plannedDurationDays} days
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Draft Tasks Table */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Workflow Draft Tasks (Isolated from Operational Tasks)
                    </h4>
                    <div className="overflow-x-auto rounded-md border border-white/[0.06]">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#0B0E14] text-slate-500 border-b border-white/[0.06]">
                          <tr>
                            <th className="py-2 px-3 font-medium">Task</th>
                            <th className="py-2 px-3 font-medium">Dept</th>
                            <th className="py-2 px-3 font-medium">Proposed Owner</th>
                            <th className="py-2 px-3 font-medium">Status</th>
                            <th className="py-2 px-3 font-medium">Due</th>
                            <th className="py-2 px-3 font-medium text-right">Edit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05] text-slate-300">
                          {selectedWorkflow.tasks.map((task) => {
                            const isEditing = editingTaskId === task.taskId;
                            return (
                              <tr key={task.taskId}>
                                <td className="py-2 px-3">
                                  {isEditing ? (
                                    <input
                                      value={editTaskTitle}
                                      onChange={(e) => setEditTaskTitle(e.target.value)}
                                      className={`${inputClassName} py-1 text-xs`}
                                    />
                                  ) : (
                                    <div>
                                      <div className="font-medium text-slate-200">{task.title}</div>
                                      <div className="text-[10px] font-mono text-slate-500">
                                        {task.taskId} · {task.estimatedEffort} · {task.approvalStatus}
                                      </div>
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-3">{task.departmentId}</td>
                                <td className="py-2 px-3">
                                  {isEditing ? (
                                    <input
                                      value={editTaskOwner}
                                      onChange={(e) => setEditTaskOwner(e.target.value)}
                                      className={`${inputClassName} py-1 text-xs`}
                                    />
                                  ) : (
                                    <span className="text-slate-400">
                                      {task.proposedAssigneeLabel}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3">
                                  {isEditing ? (
                                    <select
                                      value={editTaskStatus}
                                      onChange={(e) =>
                                        setEditTaskStatus(e.target.value as WorkflowTaskStatus)
                                      }
                                      className={`${inputClassName} py-1 text-xs`}
                                    >
                                      <option value="draft">draft</option>
                                      <option value="planned">planned</option>
                                      <option value="in_progress_demo">in_progress_demo</option>
                                      <option value="blocked">blocked</option>
                                      <option value="completed_demo">completed_demo</option>
                                    </select>
                                  ) : (
                                    <span className="font-mono text-[11px]">{task.status}</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 font-mono text-[11px]">
                                  {isEditing ? (
                                    <input
                                      type="date"
                                      value={editTaskDue}
                                      onChange={(e) => setEditTaskDue(e.target.value)}
                                      className={`${inputClassName} py-1 text-xs`}
                                    />
                                  ) : (
                                    task.proposedDueDate
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {isEditing ? (
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={saveEditTask}
                                        disabled={busy}
                                        className="text-[#5B8CFF] hover:text-blue-300 font-medium cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingTaskId(null)}
                                        className="text-slate-400 hover:text-slate-200 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => startEditTask(task)}
                                      className="text-[#5B8CFF] hover:text-blue-300 font-medium cursor-pointer"
                                    >
                                      Edit
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Milestones & Dependency Visualization */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Milestones ({selectedWorkflow.milestones.length})
                      </h4>
                      <div className="space-y-2">
                        {selectedWorkflow.milestones.map((m) => (
                          <div
                            key={m.milestoneId}
                            className="p-2.5 rounded bg-[#0B0E14] border border-white/[0.06] space-y-1 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-200">{m.title}</span>
                              <span
                                className={`text-[10px] font-mono ${
                                  m.status === 'overdue_planned'
                                    ? 'text-rose-400'
                                    : m.status === 'completed_demo'
                                      ? 'text-emerald-400'
                                      : 'text-slate-400'
                                }`}
                              >
                                {m.targetDate}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">{m.successCriteria}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Dependency Flow ({dependencies?.edgeCount ?? 0} edges)
                      </h4>
                      <div className="p-3 rounded bg-[#0B0E14] border border-white/[0.06] space-y-2 text-xs">
                        {dependencies && dependencies.edges.length > 0 ? (
                          dependencies.edges.map((edge, i) => (
                            <div key={i} className="flex items-center gap-1.5 text-[11px]">
                              <span className="px-2 py-0.5 rounded bg-[#131822] border border-white/[0.08] text-slate-300 truncate max-w-[140px]">
                                {taskById.get(edge.dependsOnTaskId)?.title ?? edge.dependsOnTaskId}
                              </span>
                              <ArrowRight className="w-3 h-3 text-[#5B8CFF] shrink-0" />
                              <span className="px-2 py-0.5 rounded bg-[#1456FF]/10 border border-[#1456FF]/30 text-[#8AB0FF] truncate max-w-[140px]">
                                {taskById.get(edge.taskId)?.title ?? edge.taskId}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-slate-500">No inter-task dependencies defined.</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Workflow History */}
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Workflow History</span>
                    </h4>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {selectedWorkflow.stateHistory.map((h) => (
                        <div
                          key={h.id}
                          className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#0B0E14]"
                        >
                          <span>
                            <span className="font-mono text-slate-300">{h.action}</span> →{' '}
                            <span className="text-slate-200">{h.toState}</span> · {h.note}
                          </span>
                          <span className="font-mono text-slate-500">
                            {formatShortTime(h.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </Surface>
              ) : (
                <EmptyState
                  title="Select a workflow to inspect"
                  description="Choose any workflow from the queue on the left."
                />
              )}
            </div>
          </div>

          {/* Workload Summaries */}
          {analytics && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Surface className="p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Draft Tasks by Department (Simulated)
                </h3>
                <div className="space-y-2">
                  {Object.entries(analytics.tasksByDepartment).map(([dept, count]) => (
                    <div key={dept} className="flex items-center justify-between text-xs">
                      <span className="capitalize text-slate-300">{dept}</span>
                      <span className="font-mono text-slate-100">{count}</span>
                    </div>
                  ))}
                </div>
              </Surface>
              <Surface className="p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Workload by Proposed Owner (No Real Employees Assigned)
                </h3>
                <div className="space-y-2">
                  {analytics.workloadByProposedOwner.slice(0, 6).map((item) => (
                    <div key={item.owner} className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 truncate pr-2">{item.owner}</span>
                      <span className="font-mono text-slate-100 shrink-0">{item.taskCount}</span>
                    </div>
                  ))}
                </div>
              </Surface>
            </div>
          )}
        </div>
      ) : subTab === 'approvals' ? (
        <div className="space-y-4">
          {pendingApprovals.length === 0 ? (
            <EmptyState
              title="No workflows awaiting approval"
              description="Submit a DRAFT workflow for human review to populate this queue."
            />
          ) : (
            pendingApprovals.map((wf) => (
              <Surface key={wf.workflowId} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{wf.title}</h3>
                    <p className="text-xs text-slate-400">
                      {formatDivision(wf.divisionId)} · {wf.tasks.length} draft tasks · Created by{' '}
                      {wf.createdBy}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded border bg-amber-500/12 text-amber-300 border-amber-500/30">
                    PENDING_APPROVAL
                  </span>
                </div>
                <p className="text-xs text-slate-300">{wf.objective}</p>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLifecycle(wf.workflowId, 'approve')}
                    className={buttonPrimaryClassName}
                  >
                    Approve Plan (Demo)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLifecycle(wf.workflowId, 'request-changes')}
                    className={buttonSecondaryClassName}
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLifecycle(wf.workflowId, 'reject')}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-rose-500/15 border border-rose-500/35 text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </Surface>
            ))
          )}
        </div>
      ) : subTab === 'templates' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {templates.map((tpl) => (
            <Surface key={tpl.templateId} className="p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono text-amber-300/90">DEMO TEMPLATE</span>
                  <span className="text-[11px] text-slate-500">
                    {formatDivision(tpl.divisionId)}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-100">{tpl.name}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{tpl.description}</p>
                <p className="text-[11px] text-slate-500 font-mono">
                  {tpl.tasks.length} tasks · {tpl.milestones.length} milestones ·{' '}
                  {tpl.plannedDurationDays}d
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleGenerateFromTemplate(tpl)}
                className={`${buttonPrimaryClassName} w-full justify-center`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Draft Workflow</span>
              </button>
            </Surface>
          ))}
        </div>
      ) : (
        <Surface className="p-5 max-w-2xl space-y-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGenMode('ai')}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                genMode === 'ai'
                  ? 'bg-[#1456FF]/20 text-[#8AB0FF] border border-[#1456FF]/40'
                  : 'bg-[#0B0E14] text-slate-400 border border-white/[0.08]'
              }`}
            >
              Generate from AI Recommendation
            </button>
            <button
              type="button"
              onClick={() => setGenMode('manual')}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                genMode === 'manual'
                  ? 'bg-[#1456FF]/20 text-[#8AB0FF] border border-[#1456FF]/40'
                  : 'bg-[#0B0E14] text-slate-400 border border-white/[0.08]'
              }`}
            >
              Create Manually
            </button>
          </div>

          {genMode === 'ai' ? (
            <form onSubmit={handleGenerateAi} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel htmlFor="gen-source">Source Engine</FieldLabel>
                  <select
                    id="gen-source"
                    value={genSourceType}
                    onChange={(e) => setGenSourceType(e.target.value as WorkflowSourceType)}
                    className={inputClassName}
                  >
                    <option value="ceo_intelligence">CEO Intelligence (Phase 4)</option>
                    <option value="proposed_strategy">Proposed Strategy (Phase 4)</option>
                    <option value="task_plan">AI Draft Task Plan (Phase 4)</option>
                    <option value="executive_agent">Executive AI Advisor (Phase 5)</option>
                  </select>
                </div>
                {genSourceType === 'executive_agent' && (
                  <div>
                    <FieldLabel htmlFor="gen-agent">Executive Advisor</FieldLabel>
                    <select
                      id="gen-agent"
                      value={genAgentId}
                      onChange={(e) => setGenAgentId(e.target.value)}
                      className={inputClassName}
                    >
                      <option value="ai-coo">AI COO</option>
                      <option value="ai-cfo">AI CFO</option>
                      <option value="ai-cro">AI CRO</option>
                      <option value="ai-cmo">AI CMO (Adziink)</option>
                      <option value="ai-cto">AI CTO (Adziink)</option>
                      <option value="ai-chro">AI CHRO</option>
                      <option value="ai-customer-success">AI Customer Success</option>
                      <option value="ai-business-setup">AI Business Setup (Tamkin)</option>
                    </select>
                  </div>
                )}
              </div>
              <div>
                <FieldLabel htmlFor="gen-title">Title Override (Optional)</FieldLabel>
                <input
                  id="gen-title"
                  value={genTitle}
                  onChange={(e) => setGenTitle(e.target.value)}
                  placeholder="e.g. Q1 Retainer Growth Plan"
                  className={inputClassName}
                />
              </div>
              <div>
                <FieldLabel htmlFor="gen-prompt">CEO Planning Objective</FieldLabel>
                <textarea
                  id="gen-prompt"
                  rows={3}
                  value={genPrompt}
                  onChange={(e) => setGenPrompt(e.target.value)}
                  placeholder="Describe the objective to transform into a DRAFT workflow..."
                  className={inputClassName}
                />
              </div>
              <button type="submit" disabled={busy} className={buttonPrimaryClassName}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Generate DRAFT Workflow</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleCreateManual} className="space-y-4">
              <div>
                <FieldLabel htmlFor="man-title">Workflow Title</FieldLabel>
                <input
                  id="man-title"
                  required
                  value={genTitle}
                  onChange={(e) => setGenTitle(e.target.value)}
                  placeholder="e.g. Tamkin Renewal Sprint"
                  className={inputClassName}
                />
              </div>
              <div>
                <FieldLabel htmlFor="man-desc">Objective & Description</FieldLabel>
                <textarea
                  id="man-desc"
                  rows={2}
                  value={manualDesc}
                  onChange={(e) => setManualDesc(e.target.value)}
                  className={inputClassName}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel htmlFor="man-dept">Department</FieldLabel>
                  <select
                    id="man-dept"
                    value={manualDept}
                    onChange={(e) => setManualDept(e.target.value as Department['key'] | 'company')}
                    className={inputClassName}
                  >
                    <option value="company">Company-Wide</option>
                    <option value="sales">Sales</option>
                    <option value="marketing">Marketing</option>
                    <option value="operations">Operations</option>
                    <option value="finance">Finance</option>
                    <option value="technology">Technology</option>
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="man-prio">Priority</FieldLabel>
                  <select
                    id="man-prio"
                    value={manualPriority}
                    onChange={(e) => setManualPriority(e.target.value as WorkflowPriority)}
                    className={inputClassName}
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="man-task">Initial Draft Task (Optional)</FieldLabel>
                <input
                  id="man-task"
                  value={manualTaskTitle}
                  onChange={(e) => setManualTaskTitle(e.target.value)}
                  placeholder="e.g. Compile renewal target checklist"
                  className={inputClassName}
                />
              </div>
              <button type="submit" disabled={busy} className={buttonPrimaryClassName}>
                <Plus className="w-4 h-4" />
                <span>Create DRAFT Workflow</span>
              </button>
            </form>
          )}
        </Surface>
      )}
    </div>
  );
}
