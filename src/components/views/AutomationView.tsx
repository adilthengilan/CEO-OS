import React from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  departmentLabel,
  divisionLabel,
  matchesDivisionScope,
} from '../../utils/formatters';
import { EmptyState, SectionHeader, Surface } from '../ui/Primitives';

export function AutomationView() {
  const { state, divisionScope } = useWorkspace();

  const workflows = state.workflows.filter((w) =>
    matchesDivisionScope(w.division, divisionScope),
  );
  const history = state.executionHistory.filter((h) =>
    matchesDivisionScope(h.division, divisionScope),
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Automation Center"
        subtitle={`Workflow directory, automation status, and execution history for ${divisionLabel(divisionScope)}. No live workflows or autonomous agents execute in this build.`}
      />

      <Surface className="overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07]">
          <h2 className="text-base font-semibold text-slate-100">Workflow Directory</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Blueprints reserved for the secure Node.js backend orchestration layer.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                <th className="py-3 px-5">Workflow</th>
                <th className="py-3 px-3">Division</th>
                <th className="py-3 px-3">Trigger</th>
                <th className="py-3 px-3">Safety Gate</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-5 text-right">Last Run</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-[13px]">
              {workflows.map((wf) => (
                <tr key={wf.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 px-5 max-w-xs">
                    <div className="font-medium text-slate-100">{wf.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {departmentLabel(wf.departmentId)} · {wf.description}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-slate-300 whitespace-nowrap">
                    {divisionLabel(wf.division)}
                  </td>
                  <td className="py-3.5 px-3 text-slate-400">{wf.trigger}</td>
                  <td className="py-3.5 px-3 text-slate-400 max-w-xs">{wf.safetyGate}</td>
                  <td className="py-3.5 px-3 text-xs text-amber-400 whitespace-nowrap">
                    {wf.status === 'blueprint'
                      ? 'Blueprint Only'
                      : wf.status === 'awaiting_approval_setup'
                        ? 'Awaiting Setup'
                        : 'Paused (No Backend)'}
                  </td>
                  <td className="py-3.5 px-5 text-right text-xs text-slate-500 whitespace-nowrap">
                    {wf.lastRun}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Execution History Interface */}
      <div className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Execution History</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Displays verified backend workflow runs once orchestration is connected.
          </p>
        </div>
        {history.length === 0 ? (
          <EmptyState
            title="No workflow executions recorded"
            description="Autonomous execution is intentionally disabled in this foundation release. Real execution logs will appear here once approved workflows run via the Node.js backend."
          />
        ) : (
          <Surface className="divide-y divide-white/[0.06]">
            {history.map((log) => (
              <div key={log.id} className="px-5 py-3.5 text-xs flex justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-100">{log.workflowName}</div>
                  <div className="text-slate-400">{log.summary}</div>
                </div>
                <div className="font-mono text-slate-500 whitespace-nowrap">{log.timestamp}</div>
              </div>
            ))}
          </Surface>
        )}
      </div>
    </div>
  );
}
