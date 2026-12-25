import React, { useState } from 'react';
import { ArrowUpRight, Check, Plus, Send, Server } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { submitIntelligenceRequest } from '../../services/repository';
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
} from '../ui/Primitives';

interface ExchangeMessage {
  id: string;
  role: 'user' | 'system';
  text: string;
  meta?: string;
}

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
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ExchangeMessage[]>([
    {
      id: 'init-1',
      role: 'system',
      text: 'Connected to the Node.js orchestration boundary (/api/intelligence/request). Live AI execution and autonomous tool calling remain intentionally disabled in this build so no fake AI responses are shown.',
      meta: 'Orchestration Boundary · Ready for Backend Integration',
    },
  ]);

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
      { id: `u-${Date.now()}`, role: 'user', text: trimmed, meta: state.profile.displayName },
    ]);
    setPrompt('');
    setSending(true);

    try {
      const response = await submitIntelligenceRequest(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `s-${Date.now()}`,
          role: 'system',
          text: response.message,
          meta: `Backend Response · ${response.status}`,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'system',
          text: 'Unable to reach /api/intelligence/request. Verify the Express server is running.',
          meta: 'Connection Error',
        },
      ]);
    } finally {
      setSending(false);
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

  return (
    <div className="space-y-6">
      <SectionHeader
        title="CEO Intelligence"
        subtitle="AI CEO interface, business performance summary, and strict separation between unexecuted recommendations and verified executed actions."
        actions={
          <button
            type="button"
            onClick={() => setDecisionDrawerOpen(true)}
            disabled={!permissions.canCreateTasks}
            className={buttonSecondaryClassName}
          >
            <Plus className="w-4 h-4" />
            <span>Log Decision</span>
          </button>
        }
      />

      {/* AI CEO Prompt Interface + Business Performance Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Surface className="xl:col-span-8 flex flex-col min-h-[380px]">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Server className="w-3.5 h-3.5 text-[#5B8CFF]" />
              <span className="font-medium">AI CEO Orchestration Interface</span>
            </div>
            <span className="text-[11px] text-amber-400">
              Live AI Execution Disabled · DEMO Mode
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
            className="p-4 border-t border-white/[0.07] flex items-center gap-2.5"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Submit a strategic prompt to test the backend boundary..."
              className={inputClassName}
              aria-label="Strategic prompt"
            />
            <button
              type="submit"
              disabled={!prompt.trim() || sending}
              className={buttonPrimaryClassName}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Sending...' : 'Send'}</span>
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
