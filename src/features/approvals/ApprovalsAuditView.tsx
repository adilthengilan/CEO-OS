import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  approvalStatusLabel,
  departmentLabel,
  divisionLabel,
  formatAed,
  matchesDivisionScope,
  semanticTextClass,
} from '../../utils/formatters';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  inputClassName,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

export function ApprovalsAuditView() {
  const { state, divisionScope, permissions, reviewApproval } = useWorkspace();
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'approvals' | 'decisions' | 'audit'>('approvals');

  const approvals = state.approvals.filter((a) => matchesDivisionScope(a.division, divisionScope));
  const decisions = state.decisions.filter((d) => matchesDivisionScope(d.division, divisionScope));
  const auditLog = state.auditLog.filter((a) => matchesDivisionScope(a.division, divisionScope));

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Approvals & Audit"
        subtitle={`Pending approvals, decision history, and audit activity for ${divisionLabel(divisionScope)}.`}
      />

      <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07] self-start">
        <button
          type="button"
          onClick={() => setTab('approvals')}
          className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer ${
            tab === 'approvals' ? 'bg-[#181F2C] text-white' : 'text-slate-400'
          }`}
        >
          Pending Approvals ({approvals.filter((a) => a.status === 'pending').length})
        </button>
        <button
          type="button"
          onClick={() => setTab('decisions')}
          className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer ${
            tab === 'decisions' ? 'bg-[#181F2C] text-white' : 'text-slate-400'
          }`}
        >
          Decision History ({decisions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer ${
            tab === 'audit' ? 'bg-[#181F2C] text-white' : 'text-slate-400'
          }`}
        >
          Audit Activity ({auditLog.length})
        </button>
      </div>

      {tab === 'approvals' && (
        <Surface className="divide-y divide-white/[0.06]">
          {approvals.map((item) => {
            const tone =
              item.status === 'approved' ? 'good' : item.status === 'rejected' ? 'bad' : 'warn';
            return (
              <div key={item.id} className="p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 max-w-3xl">
                    <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-slate-500">{item.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{divisionLabel(item.division)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{departmentLabel(item.departmentId)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${semanticTextClass(tone)}`}>
                        {approvalStatusLabel(item.status)}
                      </span>
                      {typeof item.amountAed === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-200">
                            {formatAed(item.amountAed)}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-[15px] font-semibold text-slate-100">{item.title}</h3>
                    <p className="text-[13px] text-slate-300 leading-relaxed">{item.summary}</p>
                    {item.reviewNote && (
                      <p className="text-xs text-slate-400">
                        Review ({item.reviewedBy} · {item.reviewedAt}): {item.reviewNote}
                      </p>
                    )}
                  </div>

                  {item.status === 'pending' && (
                    <div className="flex flex-col gap-2 w-full lg:w-72 shrink-0">
                      <input
                        type="text"
                        disabled={!permissions.canApprove}
                        value={notesById[item.id] ?? ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Optional review note..."
                        className={inputClassName}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!permissions.canApprove}
                          onClick={() =>
                            reviewApproval(item.id, 'approved', notesById[item.id] ?? '')
                          }
                          className={`${buttonPrimaryClassName} flex-1`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={!permissions.canApprove}
                          onClick={() =>
                            reviewApproval(item.id, 'rejected', notesById[item.id] ?? '')
                          }
                          className={`${buttonSecondaryClassName} flex-1`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </Surface>
      )}

      {tab === 'decisions' && (
        <Surface className="divide-y divide-white/[0.06]">
          {decisions.map((dec) => (
            <div key={dec.id} className="p-5 space-y-1.5">
              <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                <span className="font-mono text-slate-500">{dec.id}</span>
                <span aria-hidden="true">·</span>
                <span>{divisionLabel(dec.division)}</span>
                <span aria-hidden="true">·</span>
                <span>{departmentLabel(dec.departmentId)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{dec.decidedAt}</span>
              </div>
              <h3 className="text-[15px] font-semibold text-slate-100">{dec.title}</h3>
              <p className="text-[13px] text-slate-300 leading-relaxed">{dec.rationale}</p>
              <p className="text-xs text-slate-400">Impact: {dec.impactSummary}</p>
            </div>
          ))}
        </Surface>
      )}

      {tab === 'audit' && (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Timestamp</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[12px]">
                {auditLog.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-5 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {entry.timestamp}
                    </td>
                    <td className="py-3 px-3 text-slate-200 whitespace-nowrap">{entry.actor}</td>
                    <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                      {divisionLabel(entry.division)}
                    </td>
                    <td className="py-3 px-3 text-slate-100 font-medium whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-3 px-5 text-slate-400 max-w-md">{entry.detail}</td>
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
