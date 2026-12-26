import React, { useMemo, useState } from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  divisionLabel,
  formatAed,
  formatPercent,
  matchesDivisionScope,
} from '../../utils/formatters';
import { MetricBlock, ProgressBar, SectionHeader, Surface } from '../../components/ui/Primitives';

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
