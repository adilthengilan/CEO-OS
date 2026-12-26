import React, { useMemo, useState } from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  divisionLabel,
  formatAed,
  matchesDivisionScope,
  semanticTextClass,
} from '../../utils/formatters';
import { EmptyState, ProgressBar, SectionHeader, Surface } from '../../components/ui/Primitives';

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
            description="Switch to All Divisions or connect the Phase 3 CRM integration."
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
