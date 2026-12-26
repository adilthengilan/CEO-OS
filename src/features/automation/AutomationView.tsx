import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { ROLE_PERMISSIONS } from '../../config/permissions';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  approveAutomation,
  disableAutomation,
  fetchAutomationHistory,
  fetchAutomations,
  pauseAutomation,
  runAutomationDryRun,
  submitAutomation,
  type AutomationDefinitionItem,
  type AutomationExecutionItem,
  type AutomationLifecycleState,
} from '../../services/api/automationsApi';
import {
  fetchIntegrationStatus,
  fetchIntegrations,
  type IntegrationProviderItem,
  type IntegrationStatusSummary,
} from '../../services/api/integrationsApi';
import { divisionLabel } from '../../utils/formatters';
import {
  Drawer,
  EmptyState,
  SectionHeader,
  Surface,
  buttonGhostClassName,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
} from '../../components/ui/Primitives';
import { AutomationCreateDrawer } from './AutomationCreateDrawer';
import { IntegrationCenterPanel } from './IntegrationCenterPanel';

function lifecycleTone(state: AutomationLifecycleState): string {
  switch (state) {
    case 'ACTIVE':
    case 'APPROVED':
      return 'text-emerald-400';
    case 'PENDING_APPROVAL':
      return 'text-amber-400';
    case 'FAILED':
      return 'text-rose-400';
    case 'DISABLED':
      return 'text-slate-500';
    default:
      return 'text-slate-300';
  }
}

export function AutomationView() {
  const { divisionScope, state: wsState } = useWorkspace();
  const { verifiedIdentity } = useAuth();
  const rolePerms = verifiedIdentity ? ROLE_PERMISSIONS[verifiedIdentity.role] : null;
  const canCreate = Boolean(rolePerms?.canEditGoals);
  const canApprove = Boolean(rolePerms?.canApprove);
  const canTestConnections = Boolean(
    verifiedIdentity &&
      ['owner', 'ceo', 'department_lead', 'manager'].includes(verifiedIdentity.role),
  );

  const [activeTab, setActiveTab] = useState<'integrations' | 'automations'>('integrations');
  const [providers, setProviders] = useState<IntegrationProviderItem[]>([]);
  const [intSummary, setIntSummary] = useState<IntegrationStatusSummary | null>(null);
  const [automations, setAutomations] = useState<AutomationDefinitionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<AutomationDefinitionItem | null>(null);
  const [historyItems, setHistoryItems] = useState<AutomationExecutionItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [lastDryRun, setLastDryRun] = useState<AutomationExecutionItem | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [provList, summary, autoList] = await Promise.all([
        fetchIntegrations({ divisionScope }),
        fetchIntegrationStatus(divisionScope),
        fetchAutomations(divisionScope),
      ]);
      setProviders(provList);
      setIntSummary(summary);
      setAutomations(autoList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load Integration & Automation Center data.',
      );
    } finally {
      setLoading(false);
    }
  }, [divisionScope]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openHistory = async (def: AutomationDefinitionItem) => {
    setHistoryTarget(def);
    setHistoryLoading(true);
    try {
      const rows = await fetchAutomationHistory(def.automationId);
      setHistoryItems(rows);
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const runLifecycleAction = async (
    id: string,
    fn: () => Promise<AutomationDefinitionItem>,
  ) => {
    setActionBusyId(id);
    setError(null);
    try {
      await fn();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Automation action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDryRun = async (def: AutomationDefinitionItem) => {
    setActionBusyId(def.automationId);
    setError(null);
    try {
      const exec = await runAutomationDryRun(def.automationId, {
        triggerContext: {
          division: def.responsibleDivision === 'shared' ? 'adziink' : def.responsibleDivision,
          deal_value: 35000,
          workflow_state: 'approved',
          kpi_threshold: 78,
        },
        humanApprovedForRun: canApprove,
      });
      setLastDryRun(exec);
      await loadAll();
      await openHistory(def);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dry-run execution failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Integration & Automation Center"
        subtitle={`Modular provider catalog, approval-gated automations, and simulated dry-run orchestration for ${divisionLabel(divisionScope)}. Zero live external accounts are connected.`}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className={buttonSecondaryClassName}
              disabled={loading}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('automations');
                  setCreateOpen(true);
                }}
                className={buttonPrimaryClassName}
              >
                <Plus className="w-4 h-4" />
                Create Automation
              </button>
            )}
          </div>
        }
      />

      {/* Explicit safety notice */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
        <span className="text-amber-400 font-medium">NOT_CONNECTED</span>
        <span aria-hidden="true">·</span>
        <span className="text-[#5B8CFF] font-medium">SIMULATED</span>
        <span aria-hidden="true">·</span>
        <span className="text-slate-200 font-medium">DRY_RUN</span>
        <span aria-hidden="true">·</span>
        <span className="text-amber-400 font-medium">APPROVAL_REQUIRED</span>
        <span aria-hidden="true">·</span>
        <span>No real emails, WhatsApp messages, invoices, payments, or webhooks are sent.</span>
      </div>

      {/* Primary tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0E121A] border border-white/[0.07]">
        <button
          type="button"
          onClick={() => setActiveTab('integrations')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'integrations'
              ? 'bg-[#1456FF] text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Integration Center ({providers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('automations')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'automations'
              ? 'bg-[#1456FF] text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Automation Center ({automations.length})
        </button>
      </div>

      {activeTab === 'integrations' ? (
        <IntegrationCenterPanel
          providers={providers}
          summary={intSummary}
          divisionScope={divisionScope}
          canTest={canTestConnections}
          loading={loading}
          error={error}
          onRefresh={() => void loadAll()}
        />
      ) : (
        <div className="space-y-5">
          {error && (
            <Surface className="px-4 py-3 text-xs text-rose-300 border-rose-500/25">
              {error}
            </Surface>
          )}

          {lastDryRun && (
            <Surface className="px-5 py-4 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-medium text-slate-200">
                  Latest Dry-Run Result · {lastDryRun.mode} · {lastDryRun.status}
                </div>
                <button
                  type="button"
                  onClick={() => setLastDryRun(null)}
                  className="text-xs text-slate-500 hover:text-slate-200 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              <div className="text-xs text-slate-400">
                Conditions matched: {String(lastDryRun.conditionsMatched)} · Proposals generated:{' '}
                <span className="font-mono tabular-nums text-slate-200">
                  {lastDryRun.proposals.length}
                </span>{' '}
                · Real external actions executed:{' '}
                <span className="font-mono tabular-nums text-emerald-400">0</span>
              </div>
            </Surface>
          )}

          {automations.length === 0 ? (
            <EmptyState
              title="No automations in this division scope"
              description="Create a draft automation with explicit triggers, conditions, actions, and human approval requirements. All runs remain DRY_RUN only."
              action={
                canCreate ? (
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className={buttonPrimaryClassName}
                  >
                    Create First Automation
                  </button>
                ) : undefined
              }
            />
          ) : (
            <Surface className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                      <th className="py-3 px-5">Automation</th>
                      <th className="py-3 px-3">Trigger & Conditions</th>
                      <th className="py-3 px-3">Division</th>
                      <th className="py-3 px-3">Lifecycle</th>
                      <th className="py-3 px-3">Actions</th>
                      <th className="py-3 px-5 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-[13px]">
                    {automations.map((def) => {
                      const busy = actionBusyId === def.automationId;
                      return (
                        <tr key={def.automationId} className="hover:bg-white/[0.02]">
                          <td className="py-3.5 px-5 max-w-xs">
                            <div className="font-medium text-slate-100">{def.name}</div>
                            <div className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                              {def.description}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                              Owner: {def.ownerName} · {def.department}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-xs text-slate-300 max-w-[200px]">
                            <div className="font-mono text-slate-200">{def.trigger.type}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {def.conditions.length} condition(s) · APPROVAL_REQUIRED
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-xs text-slate-400 whitespace-nowrap">
                            {def.responsibleDivision === 'shared'
                              ? 'Shared'
                              : divisionLabel(def.responsibleDivision)}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className={`text-xs font-medium ${lifecycleTone(def.state)}`}>
                              {def.state}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              DRY_RUN only
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-xs text-slate-300 font-mono tabular-nums whitespace-nowrap">
                            {def.actions.length} steps
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDryRun(def)}
                                disabled={busy || def.state === 'DISABLED'}
                                className={buttonSecondaryClassName}
                              >
                                Dry-Run
                              </button>
                              {canCreate && def.state === 'DRAFT' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runLifecycleAction(def.automationId, () =>
                                      submitAutomation(def.automationId),
                                    )
                                  }
                                  className={buttonGhostClassName}
                                >
                                  Submit
                                </button>
                              )}
                              {canApprove &&
                                (def.state === 'PENDING_APPROVAL' || def.state === 'DRAFT') && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void runLifecycleAction(def.automationId, () =>
                                        approveAutomation(def.automationId, true),
                                      )
                                    }
                                    className={buttonGhostClassName}
                                  >
                                    Approve
                                  </button>
                                )}
                              {canCreate &&
                                (def.state === 'ACTIVE' || def.state === 'APPROVED') && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void runLifecycleAction(def.automationId, () =>
                                        pauseAutomation(def.automationId),
                                      )
                                    }
                                    className={buttonGhostClassName}
                                  >
                                    Pause
                                  </button>
                                )}
                              {canApprove && def.state !== 'DISABLED' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runLifecycleAction(def.automationId, () =>
                                      disableAutomation(def.automationId),
                                    )
                                  }
                                  className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-md hover:bg-rose-500/10 text-xs font-medium text-rose-400 cursor-pointer whitespace-nowrap"
                                >
                                  Disable
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void openHistory(def)}
                                className={buttonGhostClassName}
                              >
                                History
                              </button>
                            </div>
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
      )}

      <AutomationCreateDrawer
        open={createOpen}
        defaultDivisionScope={divisionScope}
        defaultOwnerName={verifiedIdentity?.displayName ?? wsState.profile.displayName}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void loadAll()}
      />

      <Drawer
        open={Boolean(historyTarget)}
        title={historyTarget ? `Execution History · ${historyTarget.name}` : 'Execution History'}
        subtitle="DRY_RUN & SIMULATED proposals only — zero real external mutations recorded."
        onClose={() => setHistoryTarget(null)}
      >
        {historyLoading ? (
          <div className="text-xs text-slate-400">Loading history…</div>
        ) : historyItems.length === 0 ? (
          <EmptyState
            title="No dry-run executions yet"
            description="Click Dry-Run on this automation to generate sanitized proposals and inspect simulated adapter outputs."
          />
        ) : (
          <div className="divide-y divide-white/[0.07]">
            {historyItems.map((exec) => (
              <div key={exec.executionId} className="py-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-100">
                    {exec.mode} · {exec.status}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {new Date(exec.executedAt).toLocaleString()}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Conditions matched: {String(exec.conditionsMatched)} · Real external actions: 0
                </div>
                {exec.proposals.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {exec.proposals.map((prop) => (
                      <div
                        key={prop.proposalId}
                        className="rounded-md bg-[#0B0E14] border border-white/[0.06] p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-200">{prop.title}</span>
                          <span className="text-[11px] font-mono text-[#5B8CFF]">
                            {prop.simulationStatus} · {prop.executionMode}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {prop.targetProviderId} · {prop.targetOperation} ·{' '}
                          {prop.approvedByHuman ? 'APPROVED_BY_HUMAN' : 'APPROVAL_REQUIRED'}
                        </div>
                        <p className="text-xs text-slate-400">{prop.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </div>
  );
}
