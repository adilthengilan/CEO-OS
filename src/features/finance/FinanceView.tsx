import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatFilsAsAed } from '../../../shared/domain/money';
import { useRevenueSummary } from '../../hooks/useCompanyData';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  divisionLabel,
  formatAed,
  formatPercent,
  matchesDivisionScope,
} from '../../utils/formatters';
import {
  CHART_AXIS_LINE,
  CHART_AXIS_TICK_STYLE,
  CHART_COLORS,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_STYLE,
} from '../../components/charts/chartTheme';
import { EmptyState, MetricBlock, SectionHeader, Surface } from '../../components/ui/Primitives';

export function FinanceView() {
  const { state, divisionScope, permissions } = useWorkspace();
  const revenueSummary = useRevenueSummary(divisionScope);

  const cashFlowSeries = useMemo(
    () =>
      state.cashFlow.map((row) => {
        const inflow =
          divisionScope === 'adziink'
            ? row.adziinkInflowAed
            : divisionScope === 'tamkin_express'
              ? row.tamkinInflowAed
              : row.adziinkInflowAed + row.tamkinInflowAed;
        const outflow =
          divisionScope === 'adziink'
            ? row.adziinkOutflowAed
            : divisionScope === 'tamkin_express'
              ? row.tamkinOutflowAed
              : row.adziinkOutflowAed + row.tamkinOutflowAed;
        return { month: row.month, inflow, outflow, net: inflow - outflow };
      }),
    [state.cashFlow, divisionScope],
  );

  const expenses = useMemo(
    () => state.expenses.filter((e) => matchesDivisionScope(e.division, divisionScope)),
    [state.expenses, divisionScope],
  );

  if (!permissions.canViewFinance) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Finance"
          subtitle="Financial reporting is separated from ordinary task operations and restricted by role."
        />
        <EmptyState
          title="Financial Access Restricted"
          description="Your current role (Department Lead) does not include financial ledger visibility. Switch to Owner / CEO or Executive Analyst in the header to view demo financial summaries."
        />
      </div>
    );
  }

  const totalRevSep = cashFlowSeries[cashFlowSeries.length - 1]?.inflow ?? 0;
  const totalExpSep = expenses.reduce((s, e) => s + e.amountAed, 0);
  const netProfitSep = totalRevSep - totalExpSep;
  const ytdRevenue = state.monthlyRevenue.reduce((s, m) => {
    const adz = m.adziinkActualDemoAed ?? 0;
    const tmk = m.tamkinActualDemoAed ?? 0;
    return (
      s +
      (divisionScope === 'adziink' ? adz : divisionScope === 'tamkin_express' ? tmk : adz + tmk)
    );
  }, 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Finance"
        subtitle={`Revenue overview, expenses, profit summary, and cash flow for ${divisionLabel(divisionScope)}. No live bank or payment connections — DEMO DATA only.`}
      />

      <Surface>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
          <MetricBlock
            label="YTD Revenue (Demo)"
            value={formatAed(ytdRevenue)}
            context="Jan–Sep recorded demo inflow"
            tone="accent"
          />
          <MetricBlock
            label="Sep Expenses (Demo)"
            value={formatAed(totalExpSep)}
            context={`${expenses.length} ledger line items`}
          />
          <MetricBlock
            label="Sep Net Profit Summary"
            value={formatAed(netProfitSep)}
            context={`${formatPercent(Math.max(0, netProfitSep), Math.max(1, totalRevSep))} demo margin`}
            tone={netProfitSep >= 0 ? 'good' : 'bad'}
          />
          <MetricBlock
            label="Sep Cash Flow Net"
            value={formatAed(cashFlowSeries[cashFlowSeries.length - 1]?.net ?? 0)}
            context="Inflow minus operating outflow"
            tone={(cashFlowSeries[cashFlowSeries.length - 1]?.net ?? 0) >= 0 ? 'good' : 'bad'}
          />
        </div>
      </Surface>

      {revenueSummary.data && (
        <Surface className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Revenue Recognition &amp; Planning Targets (DEMO DATA)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Integer-fils calculation from core data layer API ({revenueSummary.data.organizationId}) — planning targets are not actual revenue.
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {divisionLabel(revenueSummary.data.scope)}
            </span>
          </div>

          <div className="grid grid-cols-2 xl:grid-cols-4 border border-white/[0.06] rounded-md divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
            <MetricBlock
              label="Booked (Demo)"
              value={formatFilsAsAed(revenueSummary.data.totals.bookedFils)}
              context="Signed deal commitments"
            />
            <MetricBlock
              label="Invoiced (Demo)"
              value={formatFilsAsAed(revenueSummary.data.totals.invoicedFils)}
              context="Billed to clients"
            />
            <MetricBlock
              label="Collected (Demo)"
              value={formatFilsAsAed(revenueSummary.data.totals.collectedFils)}
              context="Cash received (integer fils)"
            />
            <MetricBlock
              label="Recognized (Demo)"
              value={formatFilsAsAed(revenueSummary.data.totals.recognizedFils)}
              context="Earned revenue baseline"
              tone="accent"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            {revenueSummary.data.streamTargets.map((stream) => (
              <div
                key={stream.stream}
                className="rounded-md border border-white/[0.06] bg-white/[0.015] px-4 py-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span>{stream.label}</span>
                  <span>Planning Target</span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                  {formatFilsAsAed(stream.annualPlanningTargetFils)}
                  <span className="text-[11px] font-normal text-slate-500"> / yr</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {divisionLabel(stream.primaryDivisionId)} ·{' '}
                  {formatFilsAsAed(stream.monthlyPlanningTargetFils)}/mo
                </div>
              </div>
            ))}
          </div>
        </Surface>
      )}

      <Surface className="p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-100">
            Cash Flow Overview (Apr–Sep Demo Data)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Monthly inflow vs. outflow in AED ({divisionLabel(divisionScope)}).
          </p>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cashFlowSeries} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
              <XAxis
                dataKey="month"
                tick={CHART_AXIS_TICK_STYLE}
                axisLine={CHART_AXIS_LINE}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v: number) => `${Math.round(v / 1000)}K`}
                tick={CHART_AXIS_TICK_STYLE}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(v: unknown, name: unknown) => [
                  formatAed(typeof v === 'number' ? v : 0),
                  name === 'inflow' ? 'Cash Inflow (Demo)' : 'Cash Outflow (Demo)',
                ]}
              />
              <Bar dataKey="inflow" fill={CHART_COLORS.primary} radius={[3, 3, 0, 0]} maxBarSize={26} />
              <Bar dataKey="outflow" fill={CHART_COLORS.secondary} radius={[3, 3, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Surface>

      <Surface className="overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07]">
          <h2 className="text-base font-semibold text-slate-100">Recorded Expenses (Demo)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Financial mutations are segregated from ordinary task updates and require privileged approval.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                <th className="py-3 px-5">Expense</th>
                <th className="py-3 px-3">Division</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Month</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-[13px]">
              {expenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-white/[0.025]">
                  <td className="py-3.5 px-5 font-medium text-slate-100">{exp.label}</td>
                  <td className="py-3.5 px-3 text-slate-300 whitespace-nowrap">
                    {divisionLabel(exp.division)}
                  </td>
                  <td className="py-3.5 px-3 text-xs capitalize text-slate-400">
                    {exp.category.replace('_', ' ')}
                  </td>
                  <td className="py-3.5 px-3 font-mono text-xs text-slate-400">{exp.month}</td>
                  <td
                    className={`py-3.5 px-3 text-xs font-medium ${
                      exp.status === 'recorded' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {exp.status === 'recorded' ? 'Recorded' : 'Pending Review'}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                    {formatAed(exp.amountAed)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
