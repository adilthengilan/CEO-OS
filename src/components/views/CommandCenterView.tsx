import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  divisionLabel,
  formatAed,
  formatPercent,
  matchesDivisionScope,
  semanticTextClass,
} from '../../utils/formatters';
import { MetricBlock, ProgressBar, Surface } from '../ui/Primitives';

export function CommandCenterView() {
  const {
    state,
    divisionScope,
    setDivisionScope,
    setActiveSection,
    setSelectedDepartmentId,
  } = useWorkspace();
  const [chartMode, setChartMode] = useState<'monthly' | 'split'>('monthly');

  const analytics = useMemo(() => {
    const annualTarget =
      divisionScope === 'all'
        ? state.profile.annualRevenueTarget
        : state.divisions.find((d) => d.id === divisionScope)?.annualTargetAed ??
          state.profile.annualRevenueTarget;

    const monthlyTarget =
      divisionScope === 'all'
        ? state.profile.monthlyRevenueTarget
        : state.divisions.find((d) => d.id === divisionScope)?.monthlyTargetAed ??
          state.profile.monthlyRevenueTarget;

    const series = state.monthlyRevenue.map((m) => {
      const adz = m.adziinkActualDemoAed;
      const tmk = m.tamkinActualDemoAed;
      const hasActual = adz !== null && tmk !== null;
      const actual =
        divisionScope === 'adziink'
          ? adz
          : divisionScope === 'tamkin_express'
            ? tmk
            : hasActual
              ? adz + tmk
              : null;
      const target =
        divisionScope === 'adziink'
          ? m.adziinkTargetAed
          : divisionScope === 'tamkin_express'
            ? m.tamkinTargetAed
            : m.adziinkTargetAed + m.tamkinTargetAed;

      return {
        month: m.month,
        actual,
        adziink: adz,
        tamkin: tmk,
        target,
      };
    });

    const completed = series.filter((s) => s.actual !== null);
    const ytdActual = completed.reduce((sum, s) => sum + (s.actual ?? 0), 0);
    const ytdTarget = completed.reduce((sum, s) => sum + s.target, 0);
    const ytdGap = ytdTarget - ytdActual;
    const latestMonth = completed[completed.length - 1];
    const latestActual = latestMonth?.actual ?? 0;

    const activeClients = state.clients.filter((c) =>
      matchesDivisionScope(c.division, divisionScope),
    ).length;

    const openOpportunities = state.opportunities.filter((o) =>
      matchesDivisionScope(o.division, divisionScope),
    );
    const oppValue = openOpportunities.reduce((s, o) => s + o.valueAed, 0);

    const pendingTasks = state.tasks.filter(
      (t) => t.status !== 'done' && matchesDivisionScope(t.division, divisionScope),
    );
    const criticalTasks = pendingTasks.filter((t) => t.priority === 'critical').length;

    const recentActivity = state.auditLog.filter((a) =>
      matchesDivisionScope(a.division, divisionScope),
    );

    const adziinkYtd = state.monthlyRevenue.reduce((s, m) => s + (m.adziinkActualDemoAed ?? 0), 0);
    const tamkinYtd = state.monthlyRevenue.reduce((s, m) => s + (m.tamkinActualDemoAed ?? 0), 0);

    return {
      annualTarget,
      monthlyTarget,
      series,
      ytdActual,
      ytdTarget,
      ytdGap,
      latestMonthLabel: latestMonth?.month ?? 'Sep',
      latestActual,
      activeClients,
      openOpportunitiesCount: openOpportunities.length,
      oppValue,
      pendingTasksCount: pendingTasks.length,
      criticalTasks,
      recentActivity,
      adziinkYtd,
      tamkinYtd,
      completedMonthsCount: completed.length,
    };
  }, [state, divisionScope]);

  const openDepartment = (id: (typeof state.departments)[number]['id']) => {
    setSelectedDepartmentId(id);
    setActiveSection('departments');
  };

  return (
    <div className="space-y-6">
      {/* Welcome Header & Company Overview */}
      <div className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-[#131822]">
        <img
          src="/src/assets/images/dubai_executive_architecture_1798229235801.jpg"
          alt="Dubai business district architecture"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-28 pointer-events-none"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0B0E14]/96 via-[#0B0E14]/84 to-[#0B0E14]/68 pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative px-6 py-6 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
              <span>Welcome back, {state.profile.displayName}</span>
              <span aria-hidden="true">·</span>
              <span>{divisionLabel(divisionScope)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400 font-medium">DEMO DATA</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white text-balance">
              CEO Command Center
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
              {divisionScope === 'all'
                ? 'Company-wide operating overview for Adziink (technology, software & digital marketing) and Tamkin Express (UAE company setup & consultancy). All figures are illustrative DEMO DATA.'
                : divisionScope === 'adziink'
                  ? 'Scoped to Adziink — technology, software development, digital marketing and business solutions. All figures are illustrative DEMO DATA.'
                  : 'Scoped to Tamkin Express — UAE company setup, business consultancy and related services. All figures are illustrative DEMO DATA.'}
            </p>
          </div>

          <div className="w-full lg:w-80 shrink-0 space-y-2">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-slate-400">
                Annual Revenue Progress ({formatPercent(analytics.ytdActual, analytics.annualTarget)})
              </span>
              <span className="font-mono tabular-nums text-slate-100 font-medium">
                {formatAed(analytics.ytdActual)}
              </span>
            </div>
            <ProgressBar
              value={analytics.ytdActual}
              max={analytics.annualTarget}
              tone={analytics.ytdGap > 0 ? 'warn' : 'good'}
              heightClass="h-2"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
              <span>Monthly target: {formatAed(analytics.monthlyTarget)}</span>
              <span>Annual: {formatAed(analytics.annualTarget, true)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <Surface>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
          <MetricBlock
            label="Annual Target"
            value={formatAed(analytics.annualTarget, true)}
            context={`FY${state.profile.fiscalYear} · ${divisionLabel(divisionScope)}`}
            tone="neutral"
          />
          <MetricBlock
            label="Monthly Target"
            value={formatAed(analytics.monthlyTarget)}
            context={`${analytics.latestMonthLabel} demo: ${formatAed(analytics.latestActual)}`}
            tone={analytics.latestActual >= analytics.monthlyTarget ? 'good' : 'warn'}
          />
          <MetricBlock
            label="Active Clients"
            value={String(analytics.activeClients)}
            context="Logically separated by brand"
            tone="accent"
            action={
              <button
                type="button"
                onClick={() => setActiveSection('clients')}
                className="text-xs text-[#5B8CFF] hover:text-blue-300 cursor-pointer whitespace-nowrap"
              >
                View
              </button>
            }
          />
          <MetricBlock
            label="Open Opportunities"
            value={String(analytics.openOpportunitiesCount)}
            context={`Pipeline: ${formatAed(analytics.oppValue, true)}`}
            tone="neutral"
            action={
              <button
                type="button"
                onClick={() => setActiveSection('sales')}
                className="text-xs text-[#5B8CFF] hover:text-blue-300 cursor-pointer whitespace-nowrap"
              >
                Pipeline
              </button>
            }
          />
          <MetricBlock
            label="Pending Tasks"
            value={String(analytics.pendingTasksCount)}
            context={`${analytics.criticalTasks} critical priority`}
            tone={analytics.criticalTasks > 0 ? 'warn' : 'good'}
            action={
              <button
                type="button"
                onClick={() => setActiveSection('tasks')}
                className="text-xs text-[#5B8CFF] hover:text-blue-300 cursor-pointer whitespace-nowrap"
              >
                Open
              </button>
            }
          />
        </div>
      </Surface>

      {/* Revenue Progress Chart + Segregated Division Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Surface className="xl:col-span-8 p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Revenue Progress vs. Monthly Target ({formatAed(analytics.monthlyTarget)})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                FY{state.profile.fiscalYear} illustrative DEMO DATA in AED · Jan–Sep recorded demo values
              </p>
            </div>
            {divisionScope === 'all' && (
              <div className="flex items-center gap-1 p-1 rounded-md bg-[#0B0E14] border border-white/[0.07] self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setChartMode('monthly')}
                  className={`px-3 py-1 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    chartMode === 'monthly'
                      ? 'bg-[#181F2C] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Combined
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('split')}
                  className={`px-3 py-1 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    chartMode === 'split'
                      ? 'bg-[#181F2C] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  By Division
                </button>
              </div>
            )}
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={analytics.series} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${Math.round(v / 1000)}K`}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={46}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0E121A',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                  formatter={(v: unknown, name: unknown) => {
                    const num = typeof v === 'number' ? v : 0;
                    const label =
                      name === 'adziink'
                        ? 'Adziink (Demo)'
                        : name === 'tamkin'
                          ? 'Tamkin Express (Demo)'
                          : name === 'target'
                            ? 'Monthly Target'
                            : 'Demo Revenue';
                    return [formatAed(num), label];
                  }}
                />
                {divisionScope === 'all' && chartMode === 'split' ? (
                  <>
                    <Bar dataKey="adziink" stackId="rev" fill="#1456FF" maxBarSize={28} />
                    <Bar
                      dataKey="tamkin"
                      stackId="rev"
                      fill="#475569"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={28}
                    />
                  </>
                ) : (
                  <Bar
                    dataKey="actual"
                    fill="#1456FF"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={28}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="target"
                  stroke="#94A3B8"
                  strokeWidth={1.75}
                  dot={false}
                  strokeDasharray="4 4"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-400">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1456FF]" aria-hidden="true" />
              <span>
                {divisionScope === 'all' && chartMode === 'split'
                  ? 'Adziink (Demo)'
                  : 'Demo Revenue'}
              </span>
            </span>
            {divisionScope === 'all' && chartMode === 'split' && (
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#475569]" aria-hidden="true" />
                <span>Tamkin Express (Demo)</span>
              </span>
            )}
            <span className="flex items-center gap-2">
              <span className="w-4 h-0 border-t border-dashed border-slate-400" aria-hidden="true" />
              <span>Monthly Target ({formatAed(analytics.monthlyTarget)})</span>
            </span>
          </div>
        </Surface>

        {/* Division Separation Overview */}
        <Surface className="xl:col-span-4 p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Business Divisions</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Logically separated brand records with executive rollup.
              </p>
            </div>

            <div className="space-y-4">
              {state.divisions.map((div) => {
                const ytd = div.id === 'adziink' ? analytics.adziinkYtd : analytics.tamkinYtd;
                const active = divisionScope === div.id;
                const divClients = state.clients.filter((c) => c.division === div.id).length;

                return (
                  <button
                    key={div.id}
                    type="button"
                    onClick={() => setDivisionScope(active ? 'all' : div.id)}
                    className={`w-full text-left p-4 rounded-md border transition-colors cursor-pointer space-y-2.5 ${
                      active
                        ? 'bg-[#1456FF]/[0.1] border-[#1456FF]/45'
                        : 'bg-[#0B0E14] border-white/[0.07] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-100">{div.name}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {div.tagline}
                        </div>
                      </div>
                    </div>
                    <ProgressBar value={ytd} max={div.annualTargetAed} tone="accent" />
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                      <span>{formatAed(ytd)} demo</span>
                      <span>
                        Target {formatAed(div.annualTargetAed, true)} · {divClients} clients
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveSection('intelligence')}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md bg-[#181F2C] hover:bg-[#20293A] border border-white/[0.08] text-xs font-medium text-slate-100 transition-colors cursor-pointer"
          >
            <span>Open CEO Intelligence &amp; Recommendations</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </Surface>
      </div>

      {/* Department Performance + Recent Company Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Surface className="xl:col-span-7 overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Department Performance</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Sales, Marketing, Operations, Finance &amp; Technology (demo figures)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('departments')}
              className="text-xs text-[#5B8CFF] hover:text-blue-300 cursor-pointer whitespace-nowrap"
            >
              View all
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Department</th>
                  <th className="py-2.5 px-3">Lead</th>
                  <th className="py-2.5 px-3 text-right">Demo Spend</th>
                  <th className="py-2.5 px-3 text-right">Open Tasks</th>
                  <th className="py-2.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {state.departments.map((dept) => {
                  const spend =
                    divisionScope === 'adziink'
                      ? dept.adziinkSpendDemoAed
                      : divisionScope === 'tamkin_express'
                        ? dept.tamkinSpendDemoAed
                        : dept.adziinkSpendDemoAed + dept.tamkinSpendDemoAed;
                  const openTasks = state.tasks.filter(
                    (t) =>
                      t.departmentId === dept.id &&
                      t.status !== 'done' &&
                      matchesDivisionScope(t.division, divisionScope),
                  ).length;
                  const tone =
                    dept.status === 'on_track'
                      ? 'good'
                      : dept.status === 'at_risk'
                        ? 'warn'
                        : 'bad';
                  const label =
                    dept.status === 'on_track'
                      ? 'On Track'
                      : dept.status === 'at_risk'
                        ? 'At Risk'
                        : 'Behind';

                  return (
                    <tr
                      key={dept.id}
                      onClick={() => openDepartment(dept.id)}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5 font-medium text-slate-100 whitespace-nowrap">
                        {dept.name}
                      </td>
                      <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                        {dept.leadName}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {formatAed(spend)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                        {openTasks}
                      </td>
                      <td
                        className={`py-3 px-5 text-right text-xs font-medium whitespace-nowrap ${semanticTextClass(tone)}`}
                      >
                        {label}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>

        <Surface className="xl:col-span-5 flex flex-col">
          <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Recent Company Activity</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Audit trail of recorded actions (no fake agent runs)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('approvals')}
              className="text-xs text-[#5B8CFF] hover:text-blue-300 cursor-pointer whitespace-nowrap"
            >
              Audit log
            </button>
          </div>
          <div className="divide-y divide-white/[0.06] flex-1">
            {analytics.recentActivity.slice(0, 5).map((entry) => (
              <div key={entry.id} className="px-5 py-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-100">{entry.action}</span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                    {entry.timestamp}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{entry.detail}</p>
                <div className="text-[11px] text-slate-500">
                  {entry.actor} · {divisionLabel(entry.division)}
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}
