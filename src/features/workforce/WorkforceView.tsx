import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  cancelAIJob,
  createBriefingJob,
  fetchAIJobStatus,
  fetchAIProviderStatus,
  fetchAIRateLimitStatus,
  type AIJobRecord,
  type AIProviderStatusResponse,
  type AIRateLimitStatusResponse,
} from '../../services/api/aiStatusApi';
import {
  analyzeWithExecutiveAgent,
  consultExecutiveAgent,
  fetchExecutiveAgents,
  type AgentConsultationResponse,
  type ConsolidatedBriefingResponse,
  type ExecutiveAgentDefinition,
  type ExecutiveAgentId,
} from '../../services/api/workforceApi';
import type {
  AgentProfile,
  AgentStatus,
  AgentType,
  DepartmentId,
  DivisionId,
} from '../../types/domain';
import {
  agentStatusLabel,
  departmentLabel,
  divisionLabel,
  matchesDivisionScope,
  semanticTextClass,
} from '../../utils/formatters';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  Drawer,
  EmptyState,
  FieldLabel,
  inputClassName,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

interface SessionHistoryItem {
  id: string;
  kind: 'consult' | 'analyze' | 'briefing';
  label: string;
  divisionScope: string;
  timestamp: string;
  promptSummary: string;
  consultation?: AgentConsultationResponse;
  briefing?: ConsolidatedBriefingResponse;
}

const SAMPLE_PROMPTS: Record<ExecutiveAgentId, string> = {
  'ai-coo': 'Identify current delivery bottlenecks and overdue task priorities.',
  'ai-cfo': 'Review booked vs collected revenue pacing and annual target gap.',
  'ai-cro': 'Assess qualified pipeline strength and cross-division referral priorities.',
  'ai-cmo': 'Recommend digital marketing positioning for Adziink retainers.',
  'ai-cto': 'Review active software projects and milestone delivery risks.',
  'ai-chro': 'Evaluate team capacity and workload balance across departments.',
  'ai-customer-success': 'Flag active accounts needing renewal or SLA check-ins.',
  'ai-business-setup': 'Review Tamkin Express formation pipeline and target attainment.',
};

function scopeBadgeLabel(scope: string): string {
  if (scope === 'adziink') return 'Adziink';
  if (scope === 'tamkin_express') return 'Tamkin Express';
  return 'All Divisions';
}

function severityTone(severity: string): 'bad' | 'warn' | 'good' | 'accent' | 'neutral' {
  if (severity === 'critical') return 'bad';
  if (severity === 'warning' || severity === 'at_risk') return 'warn';
  if (severity === 'positive' || severity === 'on_track') return 'good';
  if (severity === 'info') return 'accent';
  return 'neutral';
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export function WorkforceView() {
  const { state, divisionScope, permissions, createAgent, updateAgent, deleteAgent } =
    useWorkspace();

  const [activeTab, setActiveTab] = useState<'executive' | 'directory'>('executive');

  // Executive AI Workforce state (backend planning-only)
  const [providerStatus, setProviderStatus] = useState<AIProviderStatusResponse | null>(null);
  const [rateLimitStatus, setRateLimitStatus] = useState<AIRateLimitStatusResponse | null>(null);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [execAgents, setExecAgents] = useState<ExecutiveAgentDefinition[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [selectedExecAgentId, setSelectedExecAgentId] = useState<ExecutiveAgentId>('ai-cfo');
  const [question, setQuestion] = useState('');
  const [consulting, setConsulting] = useState(false);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [activeJob, setActiveJob] = useState<AIJobRecord | null>(null);
  const [cancellingJob, setCancellingJob] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeConsultation, setActiveConsultation] = useState<AgentConsultationResponse | null>(
    null,
  );
  const [activeBriefing, setActiveBriefing] = useState<ConsolidatedBriefingResponse | null>(null);
  const [expandedBriefingAgent, setExpandedBriefingAgent] = useState<string | null>(null);
  const [sessionHistory, setSessionHistory] = useState<SessionHistoryItem[]>([]);

  // Legacy Spec Directory state (preserved)
  const [typeFilter, setTypeFilter] = useState<'all' | AgentType>('all');
  const [query, setQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<AgentProfile | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<AgentType>('ai');
  const [roleTitle, setRoleTitle] = useState('');
  const [division, setDivision] = useState<DivisionId | 'shared'>('shared');
  const [departmentId, setDepartmentId] = useState<DepartmentId>('sales');
  const [status, setStatus] = useState<AgentStatus>('draft');
  const [roleDescription, setRoleDescription] = useState('');
  const [capabilitiesText, setCapabilitiesText] = useState('');
  const [autonomyTier, setAutonomyTier] = useState<'manual_approval' | 'draft_only' | 'human_led'>(
    'manual_approval',
  );
  const [demoKpiLabel, setDemoKpiLabel] = useState('');
  const [demoKpiValue, setDemoKpiValue] = useState('');

  const refreshRuntimeStatus = useCallback(async () => {
    setRefreshingStatus(true);
    try {
      const [statusRes, limitRes] = await Promise.all([
        fetchAIProviderStatus().catch(() => null),
        fetchAIRateLimitStatus().catch(() => null),
      ]);
      if (statusRes) setProviderStatus(statusRes);
      if (limitRes) setRateLimitStatus(limitRes);
    } finally {
      setRefreshingStatus(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setAgentsLoading(true);
    setAgentsError(null);
    fetchExecutiveAgents('all')
      .then((list) => {
        if (!active) return;
        setExecAgents(list);
        if (list.length > 0 && !list.some((a) => a.id === selectedExecAgentId)) {
          setSelectedExecAgentId(list[0].id);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setAgentsError(err instanceof Error ? err.message : 'Unable to load executive workforce.');
      })
      .finally(() => {
        if (active) setAgentsLoading(false);
      });
    void refreshRuntimeStatus();
    return () => {
      active = false;
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [refreshRuntimeStatus]);

  const isAgentAllowedInScope = (agent: ExecutiveAgentDefinition): boolean => {
    if (divisionScope === 'all') return true;
    return agent.divisionAccess.includes(divisionScope);
  };

  const selectedExecAgent = useMemo(
    () => execAgents.find((a) => a.id === selectedExecAgentId) ?? null,
    [execAgents, selectedExecAgentId],
  );

  const inScopeCount = useMemo(
    () => execAgents.filter((a) => isAgentAllowedInScope(a)).length,
    [execAgents, divisionScope],
  );

  const recordHistory = (item: SessionHistoryItem) => {
    setSessionHistory((prev) => [item, ...prev].slice(0, 12));
  };

  const handleSelectAgent = (agent: ExecutiveAgentDefinition) => {
    setSelectedExecAgentId(agent.id);
    setActionError(null);
    setQuestion(SAMPLE_PROMPTS[agent.id]);
  };

  const handleConsult = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedExecAgent) return;
    const trimmed = question.trim();
    if (!trimmed) {
      setActionError('Enter a question for the selected executive advisor.');
      return;
    }
    setConsulting(true);
    setActionError(null);
    try {
      const response = await consultExecutiveAgent({
        agentId: selectedExecAgent.id,
        prompt: trimmed,
        divisionScope,
      });
      setActiveConsultation(response);
      recordHistory({
        id: response.requestId,
        kind: 'consult',
        label: response.agentName,
        divisionScope: response.divisionScope,
        timestamp: response.generatedAt,
        promptSummary: trimmed.length > 72 ? `${trimmed.slice(0, 72)}...` : trimmed,
        consultation: response,
      });
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Consultation request failed.');
    } finally {
      setConsulting(false);
    }
  };

  const handleAnalyze = async (agent: ExecutiveAgentDefinition) => {
    setSelectedExecAgentId(agent.id);
    setConsulting(true);
    setActionError(null);
    try {
      const response = await analyzeWithExecutiveAgent({
        agentId: agent.id,
        divisionScope,
      });
      setActiveConsultation(response);
      recordHistory({
        id: response.requestId,
        kind: 'analyze',
        label: `${response.agentName} · Diagnostic`,
        divisionScope: response.divisionScope,
        timestamp: response.generatedAt,
        promptSummary: 'Structured specialist KPI and risk analysis',
        consultation: response,
      });
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Analysis request failed.');
    } finally {
      setConsulting(false);
    }
  };

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const applyJobSnapshot = (job: AIJobRecord) => {
    setActiveJob(job);
    if (job.result) {
      setActiveBriefing(job.result);
      setExpandedBriefingAgent((prev) => prev ?? job.result!.participatingAgentIds[0] ?? null);
    }
    const isTerminal =
      job.status === 'COMPLETED' ||
      job.status === 'PARTIALLY_COMPLETED' ||
      job.status === 'RATE_LIMITED' ||
      job.status === 'FAILED' ||
      job.status === 'CANCELLED';

    if (isTerminal) {
      stopPolling();
      setBriefingLoading(false);
      void refreshRuntimeStatus();
      if (job.result) {
        recordHistory({
          id: job.jobId,
          kind: 'briefing',
          label: `CEO Briefing [${job.status}] (${job.result.participatingAgentIds.length} Advisors)`,
          divisionScope: job.result.divisionScope,
          timestamp: job.completedAt ?? job.updatedAt,
          promptSummary:
            job.status === 'PARTIALLY_COMPLETED'
              ? 'Partial result preserved across advisor pool'
              : 'Managed multi-agent executive briefing',
          briefing: job.result,
        });
      }
      if (job.status === 'RATE_LIMITED' || job.status === 'FAILED') {
        setActionError(
          job.errorMessage ??
            'Multi-agent briefing could not complete. Check provider rate-limit status before retrying.',
        );
      }
    }
  };

  const handleBriefing = async () => {
    stopPolling();
    setBriefingLoading(true);
    setActionError(null);
    try {
      const created = await createBriefingJob({
        divisionScope,
        prompt: 'Provide a concise executive status briefing for the CEO.',
      });
      applyJobSnapshot(created);
      if (created.status === 'QUEUED' || created.status === 'RUNNING') {
        pollTimerRef.current = setInterval(() => {
          void fetchAIJobStatus(created.jobId)
            .then(applyJobSnapshot)
            .catch((err: unknown) => {
              stopPolling();
              setBriefingLoading(false);
              setActionError(err instanceof Error ? err.message : 'Lost connection to briefing job.');
            });
        }, 700);
      }
    } catch (err: unknown) {
      setBriefingLoading(false);
      setActionError(err instanceof Error ? err.message : 'Consolidated briefing job failed.');
      void refreshRuntimeStatus();
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob || cancellingJob) return;
    setCancellingJob(true);
    try {
      const updated = await cancelAIJob(activeJob.jobId);
      applyJobSnapshot(updated);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to cancel briefing job.');
    } finally {
      setCancellingJob(false);
    }
  };

  // Legacy Directory handlers
  const openCreate = () => {
    setSelectedAgent(null);
    setName('');
    setType('ai');
    setRoleTitle('');
    setDivision(divisionScope === 'all' ? 'shared' : divisionScope);
    setDepartmentId('sales');
    setStatus('draft');
    setRoleDescription('');
    setCapabilitiesText('');
    setAutonomyTier('manual_approval');
    setDemoKpiLabel('Target SLA');
    setDemoKpiValue('TBD');
    setDrawerOpen(true);
  };

  const openEdit = (agent: AgentProfile) => {
    setSelectedAgent(agent);
    setName(agent.name);
    setType(agent.type);
    setRoleTitle(agent.roleTitle);
    setDivision(agent.division);
    setDepartmentId(agent.departmentId);
    setStatus(agent.status);
    setRoleDescription(agent.roleDescription);
    setCapabilitiesText(agent.capabilities.join(', '));
    setAutonomyTier(agent.autonomyTier);
    setDemoKpiLabel(agent.demoKpiLabel);
    setDemoKpiValue(agent.demoKpiValue);
    setDrawerOpen(true);
  };

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.agents.filter((a) => {
      if (!matchesDivisionScope(a.division, divisionScope)) return false;
      if (typeFilter !== 'all' && a.type !== typeFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.roleTitle.toLowerCase().includes(q) ||
        departmentLabel(a.departmentId).toLowerCase().includes(q)
      );
    });
  }, [state.agents, divisionScope, typeFilter, query]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !roleTitle.trim()) return;
    const payload = {
      name: name.trim(),
      type,
      roleTitle: roleTitle.trim(),
      division,
      departmentId,
      status: type === 'human' ? ('active_human' as const) : status,
      roleDescription: roleDescription.trim(),
      capabilities: capabilitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      modelSlot: type === 'human' ? 'Human Executive' : 'Phase 2 · Backend Orchestrated',
      autonomyTier: type === 'human' ? ('human_led' as const) : autonomyTier,
      demoKpiLabel: demoKpiLabel.trim() || 'Target Metric',
      demoKpiValue: demoKpiValue.trim() || 'TBD',
    };
    if (selectedAgent) {
      updateAgent(selectedAgent.id, payload);
    } else {
      createAgent(payload);
    }
    setDrawerOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="AI Workforce"
        subtitle="Specialist AI Executive Advisors (planning-only DEMO_AI) and workforce specification directory for Adziink Group."
        actions={
          <div className="flex items-center gap-2">
            {activeTab === 'executive' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshRuntimeStatus()}
                  disabled={refreshingStatus}
                  className={buttonSecondaryClassName}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
                  <span>Status</span>
                </button>
                {activeJob && (activeJob.status === 'QUEUED' || activeJob.status === 'RUNNING') && (
                  <button
                    type="button"
                    onClick={() => void handleCancelJob()}
                    disabled={cancellingJob}
                    className={buttonSecondaryClassName}
                  >
                    <XCircle className="w-4 h-4 text-rose-400" />
                    <span>{cancellingJob ? 'Cancelling...' : 'Cancel Job'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleBriefing()}
                  disabled={briefingLoading || execAgents.length === 0}
                  className={buttonPrimaryClassName}
                >
                  {briefingLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Layers className="w-4 h-4" />
                  )}
                  <span>Request Consolidated CEO Briefing</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={openCreate}
                disabled={!permissions.canCreateAgents}
                className={buttonPrimaryClassName}
              >
                <Plus className="w-4 h-4" />
                <span>Add Profile</span>
              </button>
            )}
          </div>
        }
      />

      {/* Primary Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07]">
          <button
            type="button"
            onClick={() => setActiveTab('executive')}
            className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer flex items-center gap-1.5 transition-colors ${
              activeTab === 'executive'
                ? 'bg-[#181F2C] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Executive Workforce</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer flex items-center gap-1.5 transition-colors ${
              activeTab === 'directory'
                ? 'bg-[#181F2C] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Spec Directory</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-[#5B8CFF]" />
          <span>Active scope:</span>
          <span className="text-slate-200 font-medium">{scopeBadgeLabel(divisionScope)}</span>
          <span aria-hidden="true">·</span>
          <span
            className={`font-mono ${
              !providerStatus
                ? 'text-slate-400'
                : providerStatus.activeProvider === 'groq'
                  ? 'text-emerald-300'
                  : 'text-amber-300/90'
            }`}
          >
            {!providerStatus
              ? 'CHECKING'
              : providerStatus.activeProvider === 'groq'
                ? 'LIVE_AI'
                : 'DEMO_AI'}{' '}
            · NOT_EXECUTED
          </span>
        </div>
      </div>

      {activeTab === 'executive' ? (
        <div className="space-y-6">
          {/* Executive Team Overview Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Surface className="p-4">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Executive Advisors</p>
              <p className="mt-1.5 text-xl font-semibold text-white font-mono">
                {execAgents.length || '—'}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {inScopeCount} compatible with {scopeBadgeLabel(divisionScope)}
              </p>
            </Surface>
            <Surface className="p-4">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Operating Mode</p>
              <p className="mt-1.5 text-xl font-semibold text-amber-300 font-mono">Planning Only</p>
              <p className="mt-1 text-xs text-slate-400">All outputs require human approval</p>
            </Surface>
            <Surface className="p-4">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Provider Engine</p>
              <p className="mt-1.5 text-xl font-semibold text-[#5B8CFF] font-mono">
                {!providerStatus
                  ? 'CHECKING'
                  : providerStatus.activeProvider === 'groq'
                    ? 'LIVE_AI'
                    : 'DEMO_AI'}
              </p>
              <p className="mt-1 text-xs text-slate-400 truncate">
                {!providerStatus
                  ? 'Contacting /api/ai/provider/status'
                  : providerStatus.activeProvider === 'groq'
                    ? `groq · ${providerStatus.model ?? 'configured'}`
                    : 'mock-agent-provider-v1'}
              </p>
            </Surface>
            <Surface className="p-4">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Autonomous Actions</p>
              <p className="mt-1.5 text-xl font-semibold text-emerald-400 font-mono">0 Executed</p>
              <p className="mt-1 text-xs text-slate-400">Zero task or financial mutations</p>
            </Surface>
          </div>

          {/* Runtime Rate-Limit & Job Queue Telemetry */}
          <Surface className="px-4 py-3 border-white/[0.075]">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-slate-300">
                <span>
                  TPM:{' '}
                  <strong className="text-slate-100">
                    {rateLimitStatus
                      ? `${rateLimitStatus.tokenBudget.remainingTokensInWindow}/${rateLimitStatus.tokenBudget.maxTokensPerMinute}`
                      : '—'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  RPM:{' '}
                  <strong className="text-slate-100">
                    {rateLimitStatus
                      ? `${rateLimitStatus.tokenBudget.remainingRequestsInWindow}/${rateLimitStatus.tokenBudget.maxRequestsPerMinute}`
                      : '—'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  QUEUE:{' '}
                  <strong className="text-slate-100">
                    {rateLimitStatus
                      ? `${rateLimitStatus.queue.queueLength}/${rateLimitStatus.queue.maxQueueLength}`
                      : '—'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  ACTIVE JOBS:{' '}
                  <strong className="text-slate-100">
                    {rateLimitStatus ? rateLimitStatus.jobs.activeJobs : '—'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span
                  className={
                    rateLimitStatus?.cooldown.active
                      ? 'text-rose-300 font-semibold'
                      : 'text-emerald-300'
                  }
                >
                  {rateLimitStatus?.cooldown.active
                    ? `COOLDOWN (~${Math.ceil(rateLimitStatus.cooldown.remainingMs / 1000)}s)`
                    : 'READY'}
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                IN_MEMORY_RUNTIME_DEMO · FALLBACK:{' '}
                {providerStatus?.fallbackEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
          </Surface>

          {/* Active Managed Briefing Job Progress */}
          {activeJob && (
            <Surface className="p-4 border-[#1456FF]/35 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <span className="text-slate-200 font-semibold">{activeJob.jobId}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span
                    className={
                      activeJob.status === 'COMPLETED'
                        ? 'text-emerald-300'
                        : activeJob.status === 'PARTIALLY_COMPLETED'
                          ? 'text-amber-300'
                          : activeJob.status === 'RATE_LIMITED' || activeJob.status === 'FAILED'
                            ? 'text-rose-300'
                            : 'text-[#8AB0FF]'
                    }
                  >
                    {activeJob.status}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-slate-400 tabular-nums">
                    {activeJob.progress.completedAgents}/{activeJob.progress.totalAgents} completed
                    {activeJob.progress.rateLimitedAgents > 0
                      ? ` · ${activeJob.progress.rateLimitedAgents} rate-limited`
                      : ''}
                    {activeJob.progress.failedAgents > 0
                      ? ` · ${activeJob.progress.failedAgents} failed`
                      : ''}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {activeJob.progress.percentComplete}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded bg-[#0B0E14] overflow-hidden border border-white/[0.06]">
                <div
                  className={`h-full transition-all duration-300 ${
                    activeJob.status === 'FAILED' || activeJob.status === 'RATE_LIMITED'
                      ? 'bg-rose-500'
                      : activeJob.status === 'PARTIALLY_COMPLETED'
                        ? 'bg-amber-400'
                        : 'bg-[#1456FF]'
                  }`}
                  style={{ width: `${activeJob.progress.percentComplete}%` }}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                {activeJob.agentStatuses.map((st) => (
                  <div
                    key={st.agentId}
                    className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/[0.06]"
                  >
                    <span className="truncate text-slate-300">{st.agentId}</span>
                    <span
                      className={`shrink-0 ${
                        st.status === 'completed'
                          ? 'text-emerald-300'
                          : st.status === 'running'
                            ? 'text-[#8AB0FF]'
                            : st.status === 'rate_limited' || st.status === 'failed'
                              ? 'text-rose-300'
                              : 'text-slate-500'
                      }`}
                    >
                      {st.status}
                    </span>
                  </div>
                ))}
              </div>
            </Surface>
          )}

          {actionError && (
            <Surface className="p-3.5 border-rose-500/30 bg-rose-500/10 flex items-center justify-between gap-3 text-xs text-rose-200">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{actionError}</span>
              </div>
              {!briefingLoading && (
                <button
                  type="button"
                  onClick={() => void handleBriefing()}
                  className="text-rose-100 underline underline-offset-2 shrink-0 cursor-pointer hover:text-white"
                >
                  Retry
                </button>
              )}
            </Surface>
          )}

          {/* 8 Specialist Agent Cards */}
          {agentsLoading ? (
            <Surface className="p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#5B8CFF]" />
              <span>Loading executive workforce specifications...</span>
            </Surface>
          ) : agentsError ? (
            <EmptyState title="Workforce unavailable" description={agentsError} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {execAgents.map((agent) => {
                const allowed = isAgentAllowedInScope(agent);
                const selected = agent.id === selectedExecAgentId;
                return (
                  <Surface
                    key={agent.id}
                    className={`p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                      selected
                        ? 'border-[#1456FF]/70 bg-[#1456FF]/[0.06]'
                        : 'hover:border-white/[0.14]'
                    } ${!allowed ? 'opacity-65' : ''}`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-md bg-[#1456FF]/15 border border-[#1456FF]/35 text-[#5B8CFF] flex items-center justify-center shrink-0">
                            <Bot className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-slate-100 truncate">
                              {agent.name}
                            </h3>
                            <p className="text-[11px] text-slate-400 truncate">{agent.role}</p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-400">
                          {agent.divisionAccess.map((d) => scopeBadgeLabel(d)).join(' + ')}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-500 font-mono">{agent.providerId}</span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                        {agent.description}
                      </p>

                      <div className="text-[11px] text-slate-400 space-y-1">
                        <p className="text-slate-500">
                          KPIs:{' '}
                          <span className="text-slate-300">
                            {agent.kpiDefinitions.map((k) => k.label).join(', ')}
                          </span>
                        </p>
                        <p className="text-slate-500">
                          Scope:{' '}
                          <span className="text-slate-300">{agent.departmentScope.join(', ')}</span>
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                      {!allowed ? (
                        <span className="text-[11px] text-amber-300/80">
                          Outside {scopeBadgeLabel(divisionScope)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-emerald-400/90">Planning ready</span>
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectAgent(agent)}
                          disabled={!allowed}
                          className="text-xs text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium"
                        >
                          Consult
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAnalyze(agent)}
                          disabled={!allowed || consulting}
                          className="text-xs text-[#5B8CFF] hover:text-blue-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium"
                        >
                          Analyze
                        </button>
                      </div>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}

          {/* Consultation Workspace + Session History */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 space-y-5">
              {/* Consultation Input Card */}
              <Surface className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-[#5B8CFF]" />
                      <span>
                        Consult Specialist:{' '}
                        {selectedExecAgent ? selectedExecAgent.name : 'Select an advisor'}
                      </span>
                    </h2>
                    {selectedExecAgent && (
                      <p className="mt-1 text-xs text-slate-400">
                        {selectedExecAgent.title} · Reports to CEO · Division policy:{' '}
                        {selectedExecAgent.divisionAccess.map((d) => scopeBadgeLabel(d)).join(', ')}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-amber-300/90 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded">
                    Recommendation Only
                  </span>
                </div>

                <form onSubmit={handleConsult} className="space-y-3">
                  <div>
                    <FieldLabel htmlFor="exec-consult-input">Executive Question</FieldLabel>
                    <textarea
                      id="exec-consult-input"
                      rows={3}
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder={
                        selectedExecAgent
                          ? SAMPLE_PROMPTS[selectedExecAgent.id]
                          : 'Ask a strategic or operational question...'
                      }
                      className={inputClassName}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">
                      Prompts are analyzed against scoped DEMO records only and are not stored in audit logs.
                    </p>
                    <div className="flex items-center gap-2">
                      {selectedExecAgent && (
                        <button
                          type="button"
                          onClick={() => handleAnalyze(selectedExecAgent)}
                          disabled={consulting || !isAgentAllowedInScope(selectedExecAgent)}
                          className={buttonSecondaryClassName}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Run Diagnostic</span>
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={
                          consulting ||
                          !selectedExecAgent ||
                          !isAgentAllowedInScope(selectedExecAgent)
                        }
                        className={buttonPrimaryClassName}
                      >
                        {consulting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Submit Question</span>
                      </button>
                    </div>
                  </div>
                </form>
              </Surface>

              {/* Active Specialist Consultation Output */}
              {activeConsultation && (
                <Surface className="p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/[0.06]">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-white">
                          {activeConsultation.agentName} Response
                        </h3>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                            activeConsultation.mode === 'LIVE_AI'
                              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                              : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                          }`}
                        >
                          {activeConsultation.mode === 'LIVE_AI'
                            ? 'LIVE AI OUTPUT'
                            : 'DEMO AI OUTPUT'}
                        </span>
                        {activeConsultation.fallbackUsed && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/12 border border-rose-500/30 text-rose-300">
                            FALLBACK USED
                          </span>
                        )}
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-white/[0.08] text-slate-300">
                          {activeConsultation.executionStatus}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1456FF]/15 border border-[#1456FF]/35 text-[#8AB0FF]">
                          Approval Required
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Provider: <span className="font-mono">{activeConsultation.provider}</span>
                        {activeConsultation.model ? (
                          <>
                            {' '}
                            · Model: <span className="font-mono">{activeConsultation.model}</span>
                          </>
                        ) : null}{' '}
                        · Scope: {scopeBadgeLabel(activeConsultation.divisionScope)} · Generated{' '}
                        {formatShortTime(activeConsultation.generatedAt)}
                        {activeConsultation.usage ? (
                          <>
                            {' '}
                            · {activeConsultation.usage.latencyMs}ms
                            {typeof activeConsultation.usage.totalTokens === 'number'
                              ? ` (${activeConsultation.usage.totalTokens} tokens)`
                              : ''}
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 italic bg-[#0B0E14] border border-white/[0.06] rounded-md px-3 py-2">
                    {activeConsultation.disclaimer}
                  </p>

                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Executive Summary
                    </h4>
                    <p className="text-sm text-slate-200 leading-relaxed">
                      {activeConsultation.executiveSummary}
                    </p>
                  </div>

                  {/* KPI Insights */}
                  {activeConsultation.kpiInsights.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        KPI Insights
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activeConsultation.kpiInsights.map((kpi) => (
                          <div
                            key={kpi.kpiKey}
                            className="p-3 rounded-md bg-[#0B0E14] border border-white/[0.06] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-slate-200">
                                {kpi.label}
                              </span>
                              <span className={`text-[11px] font-mono ${semanticTextClass(severityTone(kpi.status))}`}>
                                {kpi.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">{kpi.currentSummary}</p>
                            <p className="text-[10px] text-slate-500 font-mono">{kpi.basis}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Findings */}
                  {activeConsultation.findings.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Findings ({activeConsultation.findings.length})
                      </h4>
                      <div className="space-y-2">
                        {activeConsultation.findings.map((finding) => (
                          <div
                            key={finding.id}
                            className="p-3 rounded-md bg-[#0B0E14] border border-white/[0.06] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-slate-100">
                                {finding.title}
                              </span>
                              <span
                                className={`text-[11px] uppercase font-mono ${semanticTextClass(severityTone(finding.severity))}`}
                              >
                                {finding.severity}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">{finding.detail}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recommendations (explicitly NOT approved decisions) */}
                  {activeConsultation.recommendations.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Agent Recommendations (Not Approved Company Decisions)
                        </h4>
                        <span className="text-[10px] font-mono text-slate-500">
                          NOT_EXECUTED
                        </span>
                      </div>
                      <div className="space-y-2">
                        {activeConsultation.recommendations.map((rec) => (
                          <div
                            key={rec.id}
                            className="p-3 rounded-md bg-[#0B0E14] border border-[#1456FF]/25 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-slate-100">
                                {rec.title}
                              </span>
                              <span className="text-[11px] text-[#8AB0FF] font-mono">
                                {rec.priority} · {rec.departmentKey}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">{rec.rationale}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Proposed Strategies */}
                  {activeConsultation.proposedStrategies.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Proposed Strategies ({activeConsultation.proposedStrategies.length})
                      </h4>
                      <div className="space-y-2">
                        {activeConsultation.proposedStrategies.map((strat) => (
                          <div
                            key={strat.id}
                            className="p-3 rounded-md bg-[#0B0E14] border border-white/[0.06] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-slate-100">
                                {strat.title}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {strat.estimatedTimeline} · {strat.executionStatus}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">{strat.strategicObjective}</p>
                            <p className="text-[11px] text-slate-500">
                              Expected impact: {strat.expectedBusinessImpact}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Draft Proposed Tasks Table */}
                  {activeConsultation.proposedTasks.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Draft Proposed Tasks — Preview Only (0 Created)
                      </h4>
                      <div className="overflow-x-auto rounded-md border border-white/[0.06]">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#0B0E14] text-slate-500 border-b border-white/[0.06]">
                            <tr>
                              <th className="py-2 px-3 font-medium">Draft Task</th>
                              <th className="py-2 px-3 font-medium">Dept</th>
                              <th className="py-2 px-3 font-medium">Role</th>
                              <th className="py-2 px-3 font-medium">Priority</th>
                              <th className="py-2 px-3 font-medium">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05] text-slate-300">
                            {activeConsultation.proposedTasks.map((task) => (
                              <tr key={task.id}>
                                <td className="py-2 px-3 font-medium text-slate-200">
                                  {task.title}
                                </td>
                                <td className="py-2 px-3">{task.departmentKey}</td>
                                <td className="py-2 px-3 text-slate-400">{task.suggestedRole}</td>
                                <td className="py-2 px-3">{task.priority}</td>
                                <td className="py-2 px-3 font-mono text-[10px] text-amber-300/90">
                                  {task.executionStatus}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Dependencies, Evidence, Assumptions, Risks */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/[0.06]">
                    <div className="space-y-1.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Cross-Department Dependencies
                      </h4>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                        {activeConsultation.dependencies.map((dep, i) => (
                          <li key={`${dep.targetDepartment}-${i}`}>
                            <span className="text-slate-200 font-medium">
                              {dep.targetDepartment}:
                            </span>{' '}
                            {dep.description}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Evidence Basis
                      </h4>
                      <ul className="space-y-1 text-xs text-slate-400 list-disc list-inside">
                        {activeConsultation.evidence.map((ev, i) => (
                          <li key={i}>{ev}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Assumptions
                      </h4>
                      <ul className="space-y-1 text-xs text-slate-400 list-disc list-inside">
                        {activeConsultation.assumptions.map((as, i) => (
                          <li key={i}>{as}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Risks & Limitations
                      </h4>
                      <ul className="space-y-1 text-xs text-amber-200/80 list-disc list-inside">
                        {activeConsultation.risks.map((risk, i) => (
                          <li key={i}>{risk}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Surface>
              )}

              {/* Consolidated CEO Briefing Panel */}
              {activeBriefing && (
                <Surface className="p-5 space-y-4 border-[#1456FF]/35">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-white/[0.06]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-white">
                          Consolidated CEO Briefing
                        </h3>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                            activeBriefing.mode === 'LIVE_AI'
                              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                              : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                          }`}
                        >
                          {activeBriefing.mode === 'LIVE_AI' ? 'LIVE AI OUTPUT' : 'DEMO AI OUTPUT'}
                        </span>
                        {activeBriefing.fallbackUsed && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/12 border border-rose-500/30 text-rose-300">
                            FALLBACK USED
                          </span>
                        )}
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-white/[0.08] text-slate-300">
                          {activeBriefing.briefingStatus ?? 'COMPLETED'}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-white/[0.08] text-slate-300">
                          {activeBriefing.executionStatus}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                        Provider: {activeBriefing.provider}
                        {activeBriefing.model ? ` (${activeBriefing.model})` : ''} · Scope:{' '}
                        {scopeBadgeLabel(activeBriefing.divisionScope)} ·{' '}
                        {activeBriefing.participatingAgentIds.length} completed ·{' '}
                        {activeBriefing.skippedAgentIds.length} skipped
                        {activeBriefing.failedAgentIds && activeBriefing.failedAgentIds.length > 0
                          ? ` · ${activeBriefing.failedAgentIds.length} failed`
                          : ''}
                        {activeBriefing.rateLimitedAgentIds &&
                        activeBriefing.rateLimitedAgentIds.length > 0
                          ? ` · ${activeBriefing.rateLimitedAgentIds.length} rate-limited`
                          : ''}
                      </p>
                      {activeBriefing.tokenOptimization && (
                        <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                          Shared context reads: {activeBriefing.tokenOptimization.baseContextReads} (avoided{' '}
                          {activeBriefing.tokenOptimization.naiveContextReadsAvoided} redundant reads · ~
                          {activeBriefing.tokenOptimization.estimatedTokensSaved.toLocaleString()} est. tokens saved)
                        </p>
                      )}
                    </div>
                    {activeBriefing.partialResult && (
                      <div className="flex items-center gap-1.5 text-xs text-amber-300 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Partial results preserved</span>
                      </div>
                    )}
                  </div>

                  <p className="text-sm text-slate-200 leading-relaxed">
                    {activeBriefing.executiveSummary}
                  </p>

                  {activeBriefing.skippedAgentIds.length > 0 && (
                    <div className="text-xs text-slate-400 bg-[#0B0E14] border border-white/[0.06] rounded-md p-3">
                      <span className="font-medium text-slate-300">Skipped by division policy: </span>
                      {activeBriefing.skippedAgentIds
                        .map((s) => `${s.agentId} (${s.reason})`)
                        .join('; ')}
                    </div>
                  )}

                  {activeBriefing.crossDepartmentDependencies.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Cross-Department Dependencies
                      </h4>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                        {activeBriefing.crossDepartmentDependencies.slice(0, 8).map((dep, idx) => (
                          <li key={`${dep.fromAgentId}-${idx}`}>
                            <span className="font-mono text-[#8AB0FF]">{dep.fromAgentId}</span> →{' '}
                            <span className="font-medium">{dep.targetDepartment}</span>:{' '}
                            {dep.description}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Individual Advisor Reports
                    </h4>
                    <div className="space-y-1.5">
                      {activeBriefing.agentReports.map((report) => {
                        const isOpen = expandedBriefingAgent === report.agentId;
                        return (
                          <div
                            key={report.agentId}
                            className="rounded-md bg-[#0B0E14] border border-white/[0.06] overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBriefingAgent(isOpen ? null : report.agentId)
                              }
                              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.02]"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <span className="text-xs font-semibold text-slate-100">
                                  {report.agentName}
                                </span>
                                <span className="text-[11px] text-slate-500 truncate">
                                  {report.role}
                                </span>
                              </div>
                              <span className="text-[11px] text-slate-400 font-mono shrink-0">
                                {report.recommendations.length} rec · {report.proposedTasks.length}{' '}
                                draft
                              </span>
                            </button>
                            {isOpen && (
                              <div className="px-4 pb-3 pt-1 border-t border-white/[0.05] space-y-2 text-xs text-slate-300">
                                <p className="leading-relaxed">{report.executiveSummary}</p>
                                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                                  <span>Status: {report.executionStatus}</span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveConsultation(report)}
                                    className="text-[#5B8CFF] hover:text-blue-300 cursor-pointer font-medium"
                                  >
                                    Open full report
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Surface>
              )}

              {!activeConsultation && !activeBriefing && (
                <EmptyState
                  title="Select an advisor to start a planning consultation"
                  description="Choose any specialist advisor above, ask a question, run a diagnostic, or request a consolidated CEO briefing. Outputs are deterministic DEMO_AI proposals with zero side effects."
                />
              )}
            </div>

            {/* Session-Only Consultation History */}
            <div className="space-y-4">
              <Surface className="p-4 space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#5B8CFF]" />
                    <span>Consultation History</span>
                  </h3>
                  <p className="text-[11px] text-amber-300/85">
                    Demo History — In-Session Only (Not Persistent)
                  </p>
                </div>

                {sessionHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No consultations in this browser session yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sessionHistory.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.consultation) setActiveConsultation(item.consultation);
                          if (item.briefing) setActiveBriefing(item.briefing);
                        }}
                        className="w-full text-left p-2.5 rounded-md bg-[#0B0E14] border border-white/[0.06] hover:border-[#1456FF]/40 transition-colors cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-200 truncate">
                            {item.label}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {formatShortTime(item.timestamp)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.promptSummary}
                        </p>
                        <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
                          <span>{scopeBadgeLabel(item.divisionScope)}</span>
                          <span aria-hidden="true">·</span>
                          <span>NOT_EXECUTED</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </Surface>

              {selectedExecAgent && (
                <Surface className="p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Governance Boundaries · {selectedExecAgent.name}
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-400 list-disc list-inside">
                    {selectedExecAgent.limitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </Surface>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Preserved Legacy Agent Spec Directory & Human Team */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07] self-start">
              {([
                ['all', 'All'],
                ['ai', 'AI Agent Specs'],
                ['human', 'Human Team'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTypeFilter(key)}
                  className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
                    typeFilter === key ? 'bg-[#181F2C] text-white' : 'text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search agent or role..."
                className={`${inputClassName} pl-8 sm:w-60`}
              />
            </div>
          </div>

          {filteredAgents.length === 0 ? (
            <EmptyState
              title="No profiles in this scope"
              description="Adjust division or search filters."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredAgents.map((agent) => {
                const statusTone =
                  agent.status === 'active_human'
                    ? 'good'
                    : agent.status === 'configured'
                      ? 'accent'
                      : agent.status === 'paused'
                        ? 'warn'
                        : 'neutral';
                return (
                  <Surface key={agent.id} className="p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 border ${
                            agent.type === 'ai'
                              ? 'bg-[#1456FF]/12 border-[#1456FF]/35 text-[#5B8CFF]'
                              : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                          }`}
                        >
                          {agent.type === 'ai' ? (
                            <Bot className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-100 truncate">
                            {agent.name}
                          </h3>
                          <p className="text-xs text-slate-400 truncate">{agent.roleTitle}</p>
                        </div>
                      </div>
                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2">
                        <span>{divisionLabel(agent.division)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{departmentLabel(agent.departmentId)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={semanticTextClass(statusTone)}>
                          {agentStatusLabel(agent.status)}
                        </span>
                      </div>
                      <p className="text-[13px] text-slate-300 leading-relaxed line-clamp-3">
                        {agent.roleDescription}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        {agent.demoKpiLabel}:{' '}
                        <span className="font-mono text-slate-200">{agent.demoKpiValue}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => openEdit(agent)}
                        className="text-[#5B8CFF] hover:text-blue-300 font-medium cursor-pointer"
                      >
                        Inspect
                      </button>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      <Drawer
        open={drawerOpen}
        title={selectedAgent ? `Profile · ${selectedAgent.name}` : 'Create Workforce Profile'}
        subtitle="Specifications only — no autonomous AI agents are executing."
        onClose={() => setDrawerOpen(false)}
        footer={
          <div className="flex items-center justify-between gap-2">
            <div>
              {selectedAgent && permissions.canCreateAgents && (
                <button
                  type="button"
                  onClick={() => {
                    deleteAgent(selectedAgent.id);
                    setDrawerOpen(false);
                  }}
                  className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className={buttonSecondaryClassName}
              >
                Close
              </button>
              {permissions.canCreateAgents && (
                <button type="submit" form="agent-form" className={buttonPrimaryClassName}>
                  Save
                </button>
              )}
            </div>
          </div>
        }
      >
        <form id="agent-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="agt-name">Name</FieldLabel>
              <input
                id="agt-name"
                required
                disabled={!permissions.canCreateAgents}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel htmlFor="agt-type">Type</FieldLabel>
              <select
                id="agt-type"
                disabled={!permissions.canCreateAgents}
                value={type}
                onChange={(e) => setType(e.target.value as AgentType)}
                className={inputClassName}
              >
                <option value="ai">AI Agent Spec</option>
                <option value="human">Human Member</option>
              </select>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="agt-role">Role Title</FieldLabel>
            <input
              id="agt-role"
              required
              disabled={!permissions.canCreateAgents}
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="agt-div">Division</FieldLabel>
              <select
                id="agt-div"
                disabled={!permissions.canCreateAgents}
                value={division}
                onChange={(e) => setDivision(e.target.value as DivisionId | 'shared')}
                className={inputClassName}
              >
                <option value="shared">Shared / Both</option>
                <option value="adziink">Adziink</option>
                <option value="tamkin_express">Tamkin Express</option>
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="agt-dept">Department</FieldLabel>
              <select
                id="agt-dept"
                disabled={!permissions.canCreateAgents}
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value as DepartmentId)}
                className={inputClassName}
              >
                {state.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="agt-desc">Role Description</FieldLabel>
            <textarea
              id="agt-desc"
              rows={3}
              disabled={!permissions.canCreateAgents}
              value={roleDescription}
              onChange={(e) => setRoleDescription(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FieldLabel htmlFor="agt-caps">Planned Capabilities (comma separated)</FieldLabel>
            <input
              id="agt-caps"
              disabled={!permissions.canCreateAgents}
              value={capabilitiesText}
              onChange={(e) => setCapabilitiesText(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="agt-kpi-l">KPI Label</FieldLabel>
              <input
                id="agt-kpi-l"
                disabled={!permissions.canCreateAgents}
                value={demoKpiLabel}
                onChange={(e) => setDemoKpiLabel(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel htmlFor="agt-kpi-v">KPI Value (Demo / Target)</FieldLabel>
              <input
                id="agt-kpi-v"
                disabled={!permissions.canCreateAgents}
                value={demoKpiValue}
                onChange={(e) => setDemoKpiValue(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
