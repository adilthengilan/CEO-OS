import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  divisionLabel,
  formatAed,
  formatPercent,
  matchesDivisionScope,
  semanticTextClass,
} from '../../utils/formatters';
import { EmptyState, MetricBlock, ProgressBar, SectionHeader, Surface } from '../ui/Primitives';

export function SalesRevenueView() {
  const { state, divisionScope } = useWorkspace();
  const [tab, setTab] = useState<'overview' | 'leads' | 'opportunities' | 'deals'>('overview');

  const leads = useMemo(
    () => state.leads.filter((l) => matchesDivisionScope(l.division, divisionScope)),
    [state.leads, divisionScope],
  );
  const opportunities = useMemo(
    () => state.opportunities.filter((o) => matchesDivisionScope(o.division, divisionScope)),
    [state.opportunities, divisionScope],
  );
  const deals = useMemo(
    () => state.deals.filter((d) => matchesDivisionScope(d.division, divisionScope)),
    [state.deals, divisionScope],
  );

  const oppValue = opportunities.reduce((s, o) => s + o.valueAed, 0);
  const weightedValue = opportunities.reduce(
    (s, o) => s + (o.valueAed * o.probabilityPct) / 100,
    0,
  );
  const closedDealsValue = deals.reduce((s, d) => s + d.closedValueAed, 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Sales & Revenue"
        subtitle={`Leads, opportunities, closed deals, and revenue overview for ${divisionLabel(divisionScope)}. Clearly labeled DEMO DATA.`}
      />

      <Surface>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
          <MetricBlock label="Active Leads (Demo)" value={String(leads.length)} context="Separated by brand" />
          <MetricBlock
            label="Open Opportunities"
            value={formatAed(oppValue)}
            context={`${opportunities.length} deals · weighted ${formatAed(weightedValue, true)}`}
            tone="accent"
          />
          <MetricBlock
            label="Closed Deals (Sample)"
            value={formatAed(closedDealsValue)}
            context={`${deals.length} closed records`}
            tone="good"
          />
          <MetricBlock
            label="Target Pace / Month"
            value={formatAed(
              divisionScope === 'all'
                ? state.profile.monthlyRevenueTarget
                : state.divisions.find((d) => d.id === divisionScope)?.monthlyTargetAed ??
                    state.profile.monthlyRevenueTarget,
            )}
            context="Combined baseline: AED 83,333"
          />
        </div>
      </Surface>

      {/* Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07] self-start overflow-x-auto max-w-full">
        {([
          ['overview', 'Revenue Overview'],
          ['leads', `Leads (${leads.length})`],
          ['opportunities', `Opportunities (${opportunities.length})`],
          ['deals', `Deals (${deals.length})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === key ? 'bg-[#181F2C] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <Surface className="overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.07]">
            <h2 className="text-base font-semibold text-slate-100">
              Revenue Targets by Business Division (Demo)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Adziink and Tamkin Express records remain segregated while supporting consolidated rollup.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Division</th>
                  <th className="py-3 px-3 text-right">Annual Target</th>
                  <th className="py-3 px-3 text-right">Monthly Target</th>
                  <th className="py-3 px-3 text-right">YTD Demo Revenue</th>
                  <th className="py-3 px-5 text-right">Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {state.divisions
                  .filter((d) => divisionScope === 'all' || d.id === divisionScope)
                  .map((div) => {
                    const ytd = state.monthlyRevenue.reduce(
                      (s, m) =>
                        s +
                        (div.id === 'adziink'
                          ? (m.adziinkActualDemoAed ?? 0)
                          : (m.tamkinActualDemoAed ?? 0)),
                      0,
                    );
                    return (
                      <tr key={div.id} className="hover:bg-white/[0.025]">
                        <td className="py-4 px-5">
                          <div className="font-medium text-slate-100">{div.name}</div>
                          <div className="mt-1.5 max-w-[200px]">
                            <ProgressBar value={ytd} max={div.annualTargetAed} tone="accent" />
                          </div>
                        </td>
                        <td className="py-4 px-3 text-right font-mono tabular-nums text-slate-300">
                          {formatAed(div.annualTargetAed)}
                        </td>
                        <td className="py-4 px-3 text-right font-mono tabular-nums text-slate-300">
                          {formatAed(div.monthlyTargetAed)}
                        </td>
                        <td className="py-4 px-3 text-right font-mono tabular-nums text-slate-100 font-medium">
                          {formatAed(ytd)}
                        </td>
                        <td className="py-4 px-5 text-right font-mono tabular-nums text-[#5B8CFF]">
                          {formatPercent(ytd, div.annualTargetAed)}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {tab === 'leads' && (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Lead</th>
                  <th className="py-3 px-3">Division</th>
                  <th className="py-3 px-3">Source</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Owner</th>
                  <th className="py-3 px-5 text-right">Est. Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-white/[0.025]">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-100">{lead.name}</div>
                      <div className="text-xs text-slate-400">{lead.company}</div>
                    </td>
                    <td className="py-3.5 px-3 text-slate-300 whitespace-nowrap">
                      {divisionLabel(lead.division)}
                    </td>
                    <td className="py-3.5 px-3 text-slate-400">{lead.source}</td>
                    <td className="py-3.5 px-3 text-xs capitalize text-[#5B8CFF] font-medium">
                      {lead.status}
                    </td>
                    <td className="py-3.5 px-3 text-slate-400 whitespace-nowrap">{lead.owner}</td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {formatAed(lead.estimatedValueAed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {tab === 'opportunities' && (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Opportunity</th>
                  <th className="py-3 px-3">Division</th>
                  <th className="py-3 px-3">Stage</th>
                  <th className="py-3 px-3 text-right">Probability</th>
                  <th className="py-3 px-3 text-right">Close Date</th>
                  <th className="py-3 px-5 text-right">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {opportunities.map((opp) => (
                  <tr key={opp.id} className="hover:bg-white/[0.025]">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-100">{opp.title}</div>
                      <div className="text-xs text-slate-400">
                        {opp.company} · {opp.owner}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-slate-300 whitespace-nowrap">
                      {divisionLabel(opp.division)}
                    </td>
                    <td className="py-3.5 px-3 text-xs capitalize font-medium text-amber-400">
                      {opp.stage}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-300">
                      {opp.probabilityPct}%
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                      {opp.expectedClose}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-100 font-medium whitespace-nowrap">
                      {formatAed(opp.valueAed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {tab === 'deals' && (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Closed Deal</th>
                  <th className="py-3 px-3">Division</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Closed Date</th>
                  <th className="py-3 px-5 text-right">Value (Demo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {deals.map((deal) => (
                  <tr key={deal.id} className="hover:bg-white/[0.025]">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-100">{deal.title}</div>
                      <div className="text-xs text-slate-400">
                        {deal.company} · {deal.owner}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-slate-300 whitespace-nowrap">
                      {divisionLabel(deal.division)}
                    </td>
                    <td className="py-3.5 px-3 text-xs capitalize text-slate-300">
                      {deal.billingType.replace('_', ' ')}
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                      {deal.closedDate}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-emerald-400 font-medium whitespace-nowrap">
                      {formatAed(deal.closedValueAed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}
    </div>
  );
}

export function ClientsProjectsView() {
  const { state, divisionScope } = useWorkspace();
  const [tab, setTab] = useState<'clients' | 'projects'>('clients');

  const clients = useMemo(
    () => state.clients.filter((c) => matchesDivisionScope(c.division, divisionScope)),
    [state.clients, divisionScope],
  );
  const projects = useMemo(
    () => state.projects.filter((p) => matchesDivisionScope(p.division, divisionScope)),
    [state.projects, divisionScope],
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Clients & Projects"
        subtitle={`Segregated client directory, project overview, and delivery status for ${divisionLabel(divisionScope)}. DEMO DATA only.`}
      />

      <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07] self-start">
        <button
          type="button"
          onClick={() => setTab('clients')}
          className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
            tab === 'clients' ? 'bg-[#181F2C] text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Client Directory ({clients.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('projects')}
          className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
            tab === 'projects' ? 'bg-[#181F2C] text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Projects &amp; Delivery ({projects.length})
        </button>
      </div>

      {tab === 'clients' ? (
        clients.length === 0 ? (
          <EmptyState
            title="No clients in this division scope"
            description="Switch to All Divisions or add a client record in Phase 2 CRM integration."
          />
        ) : (
          <Surface className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[11px] font-medium text-slate-500">
                    <th className="py-3 px-5">Client</th>
                    <th className="py-3 px-3">Division</th>
                    <th className="py-3 px-3">Jurisdiction</th>
                    <th className="py-3 px-3">Service Line</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-5 text-right">Value (Demo)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-[13px]">
                  {clients.map((client) => {
                    const tone =
                      client.status === 'active'
                        ? 'good'
                        : client.status === 'renewal'
                          ? 'warn'
                          : 'accent';
                    return (
                      <tr key={client.id} className="hover:bg-white/[0.025]">
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-slate-100">{client.clientName}</div>
                          <div className="text-[11px] text-slate-500">Lead: {client.accountLead}</div>
                        </td>
                        <td className="py-3.5 px-3 text-slate-300 whitespace-nowrap">
                          {divisionLabel(client.division)}
                        </td>
                        <td className="py-3.5 px-3 text-slate-400 whitespace-nowrap">
                          {client.emirate}
                        </td>
                        <td className="py-3.5 px-3 text-slate-300">{client.serviceLine}</td>
                        <td
                          className={`py-3.5 px-3 text-xs font-medium capitalize whitespace-nowrap ${semanticTextClass(tone)}`}
                        >
                          {client.status}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {formatAed(client.contractValueDemoAed)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Surface>
        )
      ) : (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.07] text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Project</th>
                  <th className="py-3 px-3">Division</th>
                  <th className="py-3 px-3">Owner</th>
                  <th className="py-3 px-3">Delivery Status</th>
                  <th className="py-3 px-3 w-44">Progress</th>
                  <th className="py-3 px-5 text-right">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {projects.map((proj) => {
                  const tone =
                    proj.deliveryStatus === 'completed' || proj.deliveryStatus === 'on_track'
                      ? 'good'
                      : proj.deliveryStatus === 'at_risk'
                        ? 'warn'
                        : 'bad';
                  return (
                    <tr key={proj.id} className="hover:bg-white/[0.025]">
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-slate-100">{proj.projectName}</div>
                        <div className="text-xs text-slate-400">
                          {proj.clientName} · {proj.milestoneSummary}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-slate-300 whitespace-nowrap">
                        {divisionLabel(proj.division)}
                      </td>
                      <td className="py-3.5 px-3 text-slate-400 whitespace-nowrap">{proj.owner}</td>
                      <td
                        className={`py-3.5 px-3 text-xs font-medium capitalize whitespace-nowrap ${semanticTextClass(tone)}`}
                      >
                        {proj.deliveryStatus.replace('_', ' ')}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <ProgressBar
                            value={proj.progressPct}
                            max={100}
                            tone={tone === 'good' ? 'good' : tone === 'warn' ? 'warn' : 'bad'}
                          />
                          <span className="font-mono tabular-nums text-xs text-slate-400 w-9 text-right">
                            {proj.progressPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                        {proj.dueDate}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      )}
    </div>
  );
}

export function FinanceView() {
  const { state, divisionScope } = useWorkspace();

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

  const totalRevSep = cashFlowSeries[cashFlowSeries.length - 1]?.inflow ?? 0;
  const totalExpSep = expenses.reduce((s, e) => s + e.amountAed, 0);
  const netProfitSep = totalRevSep - totalExpSep;
  const ytdRevenue = state.monthlyRevenue.reduce((s, m) => {
    const adz = m.adziinkActualDemoAed ?? 0;
    const tmk = m.tamkinActualDemoAed ?? 0;
    return s + (divisionScope === 'adziink' ? adz : divisionScope === 'tamkin_express' ? tmk : adz + tmk);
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

      {/* Cash Flow Chart */}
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
                formatter={(v: unknown, name: unknown) => [
                  formatAed(typeof v === 'number' ? v : 0),
                  name === 'inflow' ? 'Cash Inflow (Demo)' : 'Cash Outflow (Demo)',
                ]}
              />
              <Bar dataKey="inflow" fill="#1456FF" radius={[3, 3, 0, 0]} maxBarSize={26} />
              <Bar dataKey="outflow" fill="#475569" radius={[3, 3, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Surface>

      {/* Expenses Ledger */}
      <Surface className="overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07]">
          <h2 className="text-base font-semibold text-slate-100">Recorded Expenses (Demo)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            No live payment or bank transactions are enabled in this foundation build.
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
