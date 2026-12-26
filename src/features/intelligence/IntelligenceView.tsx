import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Check, Plus, RefreshCw, Send, Server } from 'lucide-react';
import { formatFilsAsAed } from '../../../shared/domain/money';
import type { FilsAmount } from '../../../shared/domain/models';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  fetchAIProviderStatus,
  fetchAIRateLimitStatus,
  type AIProviderStatusResponse,
  type AIRateLimitStatusResponse,
} from '../../services/api/aiStatusApi';
import {
  submitIntelligenceRequest,
  type BrainResponse,
  type IntelligenceRequestType,
} from '../../services/api/intelligenceApi';
import type { DepartmentId, DivisionId } from '../../types/domain';
import {
  departmentLabel,
  divisionLabel,
  formatAed,
  matchesDivisionScope,
  priorityLabel,
  semanticTextClass,
} from '../../utils/formatters';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  Drawer,
  FieldLabel,
  inputClassName,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

interface ExchangeMessage {
  id: string;
  role: 'user' | 'system';
  text: string;
  meta?: string;
}

const REQUEST_TYPE_OPTIONS: readonly [IntelligenceRequestType, string][] = [
  ['company_overview', 'Company Overview'],
  ['revenue_analysis', 'Revenue Gap Analysis'],
  ['division_analysis', 'Division Analysis'],
  ['strategic_recommendations', 'Strategic Recommendations'],
  ['generate_strategy', 'Generate Strategy'],
  ['generate_task_plan', 'Generate Task Plan'],
  ['business_question', 'Business Question'],
];

export function IntelligenceView() {
  const {
    state,
    divisionScope,
    permissions,
    convertRecommendationToTask,
    addDecision,
    setActiveSection,
  } = useWorkspace();

  const [prompt, setPrompt] = useState('');
  const [requestType, setRequestType] = useState<IntelligenceRequestType>('revenue_analysis');
  const [sending, setSending] = useState(false);
  const [providerStatus, setProviderStatus] = useState<AIProviderStatusResponse | null>(null);
  const [rateLimitStatus, setRateLimitStatus] = useState<AIRateLimitStatusResponse | null>(null);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [latestOutput, setLatestOutput] = useState<BrainResponse | null>(null);
  const [messages, setMessages] = useState<ExchangeMessage[]>([
    {
      id: 'init-1',
      role: 'system',
      text: 'Connected to the AI CEO Brain planning engine. Responses are explicitly labeled LIVE AI OUTPUT or DEMO AI OUTPUT and always remain NOT_EXECUTED pending human approval.',
      meta: 'Planning Only · Tools Disabled · Approval Required',
    },
  ]);

  const refreshRuntimeStatus = useCallback(async () => {
    setRefreshingStatus(true);
    try {
      const [status, limits] = await Promise.all([
        fetchAIProviderStatus().catch(() => null),
        fetchAIRateLimitStatus().catch(() => null),
      ]);
      if (status) setProviderStatus(status);
      if (limits) setRateLimitStatus(limits);
    } finally {
      setRefreshingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshRuntimeStatus();
  }, [refreshRuntimeStatus]);

  const [decisionDrawerOpen, setDecisionDrawerOpen] = useState(false);
  const [decTitle, setDecTitle] = useState('');
  const [decRationale, setDecRationale] = useState('');
  const [decImpact, setDecImpact] = useState('');
  const [decDivision, setDecDivision] = useState<DivisionId | 'shared'>('shared');
  const [decDept, setDecDept] = useState<DepartmentId | 'company'>('sales');

  const recommendations = state.recommendations.filter((r) =>
    matchesDivisionScope(r.division, divisionScope),
  );
  const executedActions = state.executedActions.filter((e) =>
    matchesDivisionScope(e.division, divisionScope),
  );

  const ytdAdz = state.monthlyRevenue.reduce((s, m) => s + (m.adziinkActualDemoAed ?? 0), 0);
  const ytdTmk = state.monthlyRevenue.reduce((s, m) => s + (m.tamkinActualDemoAed ?? 0), 0);
  const scopedYtd =
    divisionScope === 'adziink' ? ytdAdz : divisionScope === 'tamkin_express' ? ytdTmk : ytdAdz + ytdTmk;
  const scopedTarget =
    divisionScope === 'all'
      ? state.profile.annualRevenueTarget
      : state.divisions.find((d) => d.id === divisionScope)?.annualTargetAed ??
        state.profile.annualRevenueTarget;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || sending) return;

    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        meta: `${state.profile.displayName} · ${requestType}`,
      },
    ]);
    setPrompt('');
    setSending(true);

    try {
      const response = await submitIntelligenceRequest({
        prompt: trimmed,
        requestType,
        divisionScope,
      });
      setLatestOutput(response);
      setMessages((prev) => [
        ...prev,
        {
          id: `s-${Date.now()}`,
          role: 'system',
          text: response.executiveSummary,
          meta: `${response.mode === 'LIVE_AI' ? 'LIVE AI OUTPUT' : 'DEMO AI OUTPUT'}${response.fallbackUsed ? ' (Fallback)' : ''} · ${response.provider}${response.model ? ` (${response.model})` : ''} · ${response.executionStatus} · Approval Required`,
        },
      ]);
    } catch (err: unknown) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'system',
          text:
            err instanceof Error
              ? err.message
              : 'Unable to reach /api/intelligence/request. Verify the Express server is running.',
          meta: 'Request Error · Fallback Disabled',
        },
      ]);
    } finally {
      setSending(false);
      void refreshRuntimeStatus();
    }
  };

  const handleCreateDecision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!decTitle.trim() || !decRationale.trim()) return;
    addDecision({
      title: decTitle.trim(),
      rationale: decRationale.trim(),
      impactSummary: decImpact.trim() || 'Recorded for executive oversight.',
      division: decDivision,
      departmentId: decDept,
    });
    setDecTitle('');
    setDecRationale('');
    setDecImpact('');
    setDecisionDrawerOpen(false);
  };

  const cooldownActive = Boolean(rateLimitStatus?.cooldown.active);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="CEO Intelligence"
        subtitle={`AI CEO planning engine (${
          !providerStatus
            ? 'checking provider status...'
            : providerStatus.activeProvider === 'groq'
              ? `Groq · ${providerStatus.model ?? 'LIVE_AI'}`
              : 'MockAIProvider · DEMO_AI'
        }) with strict separation between unexecuted proposals and verified executed actions.`}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshRuntimeStatus()}
              disabled={refreshingStatus}
              className={buttonSecondaryClassName}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
              <span>Refresh Status</span>
            </button>
            <button
              type="button"
              onClick={() => setDecisionDrawerOpen(true)}
              disabled={!permissions.canCreateTasks}
              className={buttonSecondaryClassName}
            >
              <Plus className="w-4 h-4" />
              <span>Log Decision</span>
            </button>
          </div>
        }
      />

      {/* Runtime AI Rate-Limit & Budget Telemetry (In-Memory Demo Metrics) */}
      <Surface className="px-5 py-3.5 border-white/[0.075]">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-slate-300">
            <span>
              PROVIDER:{' '}
              <strong className={providerStatus?.activeProvider === 'groq' ? 'text-emerald-300' : 'text-amber-300'}>
                {providerStatus ? providerStatus.activeProvider.toUpperCase() : 'CHECKING'}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              MODEL: <strong className="text-slate-100">{providerStatus?.model ?? '—'}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              TPM BUDGET:{' '}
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
              JOBS:{' '}
              <strong className="text-slate-100">
                {rateLimitStatus ? `${rateLimitStatus.jobs.activeJobs} active` : '—'}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className={cooldownActive ? 'text-rose-300 font-semibold' : 'text-emerald-300'}>
              {cooldownActive
                ? `COOLDOWN (~${Math.ceil((rateLimitStatus?.cooldown.remainingMs ?? 0) / 1000)}s)`
                : 'READY'}
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            IN_MEMORY_RUNTIME_DEMO · FALLBACK: {providerStatus?.fallbackEnabled ? 'ON' : 'OFF'} · RETRIES: {rateLimitStatus?.retryPolicy.maxRetries ?? '—'}
          </span>
        </div>
        {cooldownActive && rateLimitStatus?.cooldown.reason && (
          <p className="mt-2 text-xs text-rose-300">
            {rateLimitStatus.cooldown.reason} Retry available after cooldown resets.
          </p>
        )}
      </Surface>

      {/* AI CEO Prompt Interface + Business Performance Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Surface className="xl:col-span-8 flex flex-col min-h-[380px]">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Server className="w-3.5 h-3.5 text-[#5B8CFF]" />
              <span className="font-medium">AI CEO Brain Interface</span>
              {providerStatus && (
                <span className="font-mono text-[11px] text-slate-400">
                  ·{' '}
                  <span
                    className={
                      providerStatus.status === 'misconfigured'
                        ? 'text-rose-300'
                        : providerStatus.activeProvider === 'groq'
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                    }
                  >
                    {providerStatus.status === 'misconfigured'
                      ? 'MISCONFIGURED'
                      : providerStatus.activeProvider === 'groq'
                        ? `GROQ (${providerStatus.model ?? 'LIVE_AI'})`
                        : 'MOCK (DEMO_AI)'}
                  </span>
                </span>
              )}
            </div>
            <span className="text-[11px] text-amber-400">
              {!providerStatus
                ? 'CHECKING PROVIDER'
                : providerStatus.activeProvider === 'groq'
                  ? 'LIVE AI OUTPUT'
                  : 'DEMO AI OUTPUT'}{' '}
              · NOT_EXECUTED · Approval Required
            </span>
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto executive-scroll max-h-[300px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-lg px-4 py-3 text-[13px] leading-relaxed border ${
                    msg.role === 'user'
                      ? 'bg-[#1456FF]/20 border-[#1456FF]/35 text-slate-100'
                      : 'bg-[#0B0E14] border-white/[0.07] text-slate-300'
                  }`}
                >
                  {msg.text}
                </div>
                {msg.meta && (
                  <span className="mt-1 text-[11px] text-slate-500 font-mono">{msg.meta}</span>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSend}
            className="p-4 border-t border-white/[0.07] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as IntelligenceRequestType)}
              aria-label="Intelligence request type"
              className={`${inputClassName} sm:w-52 shrink-0`}
            >
              {REQUEST_TYPE_OPTIONS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask for revenue gap analysis, strategy, or draft task plan..."
              className={inputClassName}
              aria-label="Strategic prompt"
            />
            <button
              type="submit"
              disabled={!prompt.trim() || sending}
              className={buttonPrimaryClassName}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Analyzing...' : 'Analyze'}</span>
            </button>
          </form>
        </Surface>

        <Surface className="xl:col-span-4 p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Business Performance Summary</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {divisionLabel(divisionScope)} · Illustrative DEMO DATA
            </p>
          </div>

          <dl className="divide-y divide-white/[0.06] text-[13px]">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-slate-400">Annual Target</dt>
              <dd className="font-mono tabular-nums text-slate-100 font-medium">
                {formatAed(scopedTarget)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-slate-400">YTD Demo Revenue</dt>
              <dd className="font-mono tabular-nums text-slate-200">{formatAed(scopedYtd)}</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-slate-400">Remaining Gap</dt>
              <dd className="font-mono tabular-nums text-amber-400">
                {formatAed(Math.max(0, scopedTarget - scopedYtd))}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-slate-400">Monthly Target</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {formatAed(
                  divisionScope === 'all'
                    ? state.profile.monthlyRevenueTarget
                    : state.divisions.find((d) => d.id === divisionScope)?.monthlyTargetAed ??
                        state.profile.monthlyRevenueTarget,
                )}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-slate-400">Unconverted Proposals</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {recommendations.filter((r) => !r.convertedTaskId).length}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-slate-400">Executed Actions Logged</dt>
              <dd className="font-mono tabular-nums text-emerald-400">{executedActions.length}</dd>
            </div>
          </dl>
        </Surface>
      </div>

      {/* Latest Structured DEMO_AI Output */}
      {latestOutput && (
        <Surface className="p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-100">
                  Latest Planning Output ({latestOutput.requestType.replace(/_/g, ' ')})
                </h2>
                <span
                  className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                    latestOutput.mode === 'LIVE_AI'
                      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                  }`}
                >
                  {latestOutput.mode === 'LIVE_AI' ? 'LIVE AI OUTPUT' : 'DEMO AI OUTPUT'}
                </span>
                {latestOutput.fallbackUsed && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded border bg-rose-500/12 border-rose-500/30 text-rose-300">
                    FALLBACK USED
                  </span>
                )}
              </div>
              <p className="text-xs text-amber-400">{latestOutput.disclaimer}</p>
            </div>
            <div className="text-left sm:text-right font-mono text-[11px] text-slate-400 shrink-0 space-y-0.5">
              <div>
                {latestOutput.provider}
                {latestOutput.model ? ` · ${latestOutput.model}` : ''} · {latestOutput.executionStatus}
              </div>
              {latestOutput.usage && (
                <div className="text-slate-500">
                  {typeof latestOutput.usage.totalTokens === 'number'
                    ? `${latestOutput.usage.totalTokens} tokens · `
                    : ''}
                  {latestOutput.usage.latencyMs}ms
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-md border border-white/[0.06] bg-white/[0.015] p-3">
              <div className="text-[11px] text-slate-400">Booked</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                {formatFilsAsAed(latestOutput.revenueGap.currentBookedFils as FilsAmount)}
              </div>
            </div>
            <div className="rounded-md border border-white/[0.06] bg-white/[0.015] p-3">
              <div className="text-[11px] text-slate-400">Invoiced</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                {formatFilsAsAed(latestOutput.revenueGap.currentInvoicedFils as FilsAmount)}
              </div>
            </div>
            <div className="rounded-md border border-white/[0.06] bg-white/[0.015] p-3">
              <div className="text-[11px] text-slate-400">Collected</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                {formatFilsAsAed(latestOutput.revenueGap.currentCollectedFils as FilsAmount)}
              </div>
            </div>
            <div className="rounded-md border border-white/[0.06] bg-white/[0.015] p-3">
              <div className="text-[11px] text-slate-400">Recognized</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#5B8CFF] tabular-nums">
                {formatFilsAsAed(latestOutput.revenueGap.currentRecognizedFils as FilsAmount)}
              </div>
            </div>
          </div>

          {latestOutput.findings.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Findings ({latestOutput.findings.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {latestOutput.findings.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-md border border-white/[0.06] bg-[#0B0E14] p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="capitalize">{f.category}</span>
                      <span className="font-mono">{f.basis.replace(/_/g, ' ')}</span>
                    </div>
                    <div className="text-[13px] font-medium text-slate-100">{f.title}</div>
                    <p className="text-xs text-slate-400 leading-relaxed">{f.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {latestOutput.proposedStrategies.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Proposed Strategies — NOT_EXECUTED ({latestOutput.proposedStrategies.length})
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {latestOutput.proposedStrategies.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-md border border-white/[0.06] bg-[#0B0E14] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>{s.divisionId} · {s.departmentKey}</span>
                      <span className="font-mono text-amber-400">{s.executionStatus}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-100">{s.title}</div>
                    <p className="text-xs text-slate-400 leading-relaxed">{s.businessProblem}</p>
                    <div className="text-[11px] text-slate-500">
                      Timeline: {s.estimatedTimeline} · KPIs: {s.suggestedKpis.length}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {latestOutput.proposedTasks.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Proposed Draft Tasks — Not Created or Assigned ({latestOutput.proposedTasks.length})
              </h3>
              <div className="overflow-x-auto border border-white/[0.06] rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-slate-500 bg-white/[0.015]">
                      <th className="py-2.5 px-3">Proposed Task</th>
                      <th className="py-2.5 px-3">Division</th>
                      <th className="py-2.5 px-3">Suggested Role</th>
                      <th className="py-2.5 px-3">Effort</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {latestOutput.proposedTasks.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 px-3 text-slate-200 font-medium">{t.title}</td>
                        <td className="py-2.5 px-3 text-slate-400">{t.divisionId}</td>
                        <td className="py-2.5 px-3 text-slate-400">{t.suggestedRole}</td>
                        <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">{t.estimatedEffort}</td>
                        <td className="py-2.5 px-3 font-mono text-amber-400 whitespace-nowrap">
                          {t.executionStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1 text-xs">
            <div>
              <div className="font-semibold text-slate-300 mb-1">Evidence</div>
              <ul className="space-y-1 text-slate-400 list-disc pl-4">
                {latestOutput.evidence.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-slate-300 mb-1">Assumptions</div>
              <ul className="space-y-1 text-slate-400 list-disc pl-4">
                {latestOutput.assumptions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-slate-300 mb-1">Risks</div>
              <ul className="space-y-1 text-slate-400 list-disc pl-4">
                {latestOutput.risks.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </Surface>
      )}

      {/* Explicit Separation: Recommendations vs Executed Actions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Surface className="xl:col-span-7 overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Decision Recommendations (Not Yet Executed)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Proposed initiatives awaiting executive review or conversion into tasks.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-amber-400">
              {recommendations.length}
            </span>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {recommendations.map((rec) => {
              const pTone =
                rec.priority === 'critical' ? 'bad' : rec.priority === 'high' ? 'warn' : 'neutral';
              return (
                <div key={rec.id} className="p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className={`font-medium ${semanticTextClass(pTone)}`}>
                      {priorityLabel(rec.priority)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{divisionLabel(rec.division)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{departmentLabel(rec.departmentId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      Est. {formatAed(rec.estimatedRevenueImpactAed)}
                    </span>
                  </div>
                  <h3 className="text-[15px] font-semibold text-slate-100">{rec.title}</h3>
                  <p className="text-[13px] text-slate-300 leading-relaxed">{rec.rationale}</p>
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">
                      Status: {rec.convertedTaskId ? `Converted (${rec.convertedTaskId})` : 'Recommendation only'}
                    </span>
                    {rec.convertedTaskId ? (
                      <button
                        type="button"
                        onClick={() => setActiveSection('tasks')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#5B8CFF] hover:text-blue-300 cursor-pointer"
                      >
                        <span>View Task {rec.convertedTaskId}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => convertRecommendationToTask(rec.id)}
                        disabled={!permissions.canCreateTasks}
                        className={buttonPrimaryClassName}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Convert to Task</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Surface>

        <Surface className="xl:col-span-5 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Verified Executed Actions
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Actions actually approved and completed by humans — never simulated.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-emerald-400">
              {executedActions.length}
            </span>
          </div>
          <div className="divide-y divide-white/[0.06] flex-1">
            {executedActions.map((exe) => (
              <div key={exe.id} className="p-5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" />
                    <span>{exe.executedType === 'human' ? 'Human Executed' : 'System Rule'}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">{exe.id}</span>
                </div>
                <div className="text-[14px] font-medium text-slate-100">{exe.title}</div>
                <p className="text-xs text-slate-400 leading-relaxed">{exe.outcome}</p>
                <div className="text-[11px] text-slate-500">
                  {exe.executedBy} · {divisionLabel(exe.division)} · {exe.executedAt}
                </div>
              </div>
            ))}
            {executedActions.length === 0 && (
              <div className="px-5 py-10 text-center text-xs text-slate-500">
                No executed actions logged for this division scope yet.
              </div>
            )}
          </div>
        </Surface>
      </div>

      {/* Log Decision Drawer */}
      <Drawer
        open={decisionDrawerOpen}
        title="Log Executive Decision"
        subtitle="Recorded directly in Decision History and Audit Log."
        onClose={() => setDecisionDrawerOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDecisionDrawerOpen(false)}
              className={buttonSecondaryClassName}
            >
              Cancel
            </button>
            <button type="submit" form="decision-form" className={buttonPrimaryClassName}>
              Save Decision
            </button>
          </div>
        }
      >
        <form id="decision-form" onSubmit={handleCreateDecision} className="space-y-4">
          <div>
            <FieldLabel htmlFor="dec-title">Decision Title</FieldLabel>
            <input
              id="dec-title"
              required
              value={decTitle}
              onChange={(e) => setDecTitle(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="dec-div">Division</FieldLabel>
              <select
                id="dec-div"
                value={decDivision}
                onChange={(e) => setDecDivision(e.target.value as DivisionId | 'shared')}
                className={inputClassName}
              >
                <option value="shared">Shared / Both</option>
                <option value="adziink">Adziink</option>
                <option value="tamkin_express">Tamkin Express</option>
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="dec-dept">Department</FieldLabel>
              <select
                id="dec-dept"
                value={decDept}
                onChange={(e) => setDecDept(e.target.value as DepartmentId | 'company')}
                className={inputClassName}
              >
                <option value="company">Company-Wide</option>
                {state.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="dec-rationale">Rationale</FieldLabel>
            <textarea
              id="dec-rationale"
              required
              rows={4}
              value={decRationale}
              onChange={(e) => setDecRationale(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FieldLabel htmlFor="dec-impact">Impact Summary</FieldLabel>
            <input
              id="dec-impact"
              value={decImpact}
              onChange={(e) => setDecImpact(e.target.value)}
              className={inputClassName}
            />
          </div>
        </form>
      </Drawer>
    </div>
  );
}
