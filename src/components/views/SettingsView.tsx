import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { fetchBackendHealth, ROLE_PERMISSIONS } from '../../services/repository';
import type { BackendHealthStatus, UserRole } from '../../types/domain';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  FieldLabel,
  inputClassName,
  SectionHeader,
  Surface,
} from '../ui/Primitives';

export function SettingsView() {
  const {
    state,
    permissions,
    switchRole,
    updateAnnualTarget,
    resetToSeedData,
    exportStateJson,
    importStateJson,
    showToast,
  } = useWorkspace();

  const [targetInput, setTargetInput] = useState(String(state.profile.annualRevenueTarget));
  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  useEffect(() => {
    setTargetInput(String(state.profile.annualRevenueTarget));
  }, [state.profile.annualRevenueTarget]);

  const checkBackend = async () => {
    setCheckingHealth(true);
    setHealthError(null);
    try {
      const res = await fetchBackendHealth();
      setHealth(res);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Unable to reach /api/health');
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    void checkBackend();
  }, []);

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(targetInput);
    if (!Number.isFinite(numeric) || numeric < 10000) {
      showToast('Enter a valid annual target (min AED 10,000).', 'warn');
      return;
    }
    updateAnnualTarget(numeric);
  };

  const handleExport = () => {
    const json = exportStateJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ceo-os-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importStateJson(String(reader.result ?? ''));
      } catch {
        showToast('Failed to import snapshot: invalid JSON format.', 'warn');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Settings"
        subtitle="Workspace objectives, local RBAC role preview, Node.js backend readiness check, and browser seed data management."
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Target & Role Configuration */}
        <Surface className="xl:col-span-7 p-6 space-y-6">
          <form onSubmit={handleSaveTarget} className="space-y-4 pb-6 border-b border-white/[0.07]">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Company Financial Objective</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Updates the primary annual revenue objective referenced by Command Center and Goals.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1 max-w-xs">
                <FieldLabel htmlFor="annual-target">Annual Revenue Target (AED)</FieldLabel>
                <input
                  id="annual-target"
                  type="number"
                  min={10000}
                  step={1000}
                  disabled={!permissions.canEditSettings}
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className={`${inputClassName} font-mono tabular-nums`}
                />
              </div>
              <button
                type="submit"
                disabled={!permissions.canEditSettings}
                className={buttonPrimaryClassName}
              >
                Save Target
              </button>
            </div>
          </form>

          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Role-Based Access Preview (Local Mode)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Firebase is intentionally not added yet. This local preview models planned role
                boundaries for company-wide vs. department access.
              </p>
            </div>
            <div className="space-y-2.5">
              {(Object.keys(ROLE_PERMISSIONS) as UserRole[]).map((roleKey) => {
                const role = ROLE_PERMISSIONS[roleKey];
                const active = state.profile.currentRole === roleKey;
                return (
                  <button
                    key={roleKey}
                    type="button"
                    onClick={() => switchRole(roleKey)}
                    className={`w-full text-left p-4 rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1456FF]/[0.12] border-[#1456FF]/50'
                        : 'bg-[#0B0E14] border-white/[0.07] hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-100">{role.label}</span>
                      {active && (
                        <span className="text-xs text-[#5B8CFF] font-medium">Active</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{role.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </Surface>

        {/* Backend Readiness & Local Storage Controls */}
        <div className="xl:col-span-5 space-y-6">
          <Surface className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100">Backend API Boundary</h2>
              <button
                type="button"
                onClick={() => void checkBackend()}
                disabled={checkingHealth}
                className="text-xs text-[#5B8CFF] hover:text-blue-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {healthError ? (
              <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-3">
                {healthError}
              </div>
            ) : health ? (
              <dl className="divide-y divide-white/[0.06] text-xs">
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Server Endpoint</dt>
                  <dd className="font-mono text-emerald-400">GET /api/health · OK</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Architecture Phase</dt>
                  <dd className="font-mono text-slate-200">{health.phase}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">AI Orchestration Key</dt>
                  <dd className="text-slate-200">
                    {health.capabilities.aiOrchestrationKeyPresent ? 'Present (Server)' : 'Not Set'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Autonomous Execution</dt>
                  <dd className="text-amber-400">Disabled (Phase 1)</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Persistence Layer</dt>
                  <dd className="text-slate-200">Local Browser (Seed)</dd>
                </div>
              </dl>
            ) : (
              <div className="text-xs text-slate-500">Checking backend health...</div>
            )}
          </Surface>

          <Surface className="p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Local Seed Data Controls</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Export or restore your local Phase 1 workspace snapshot anytime.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button type="button" onClick={handleExport} className={buttonSecondaryClassName}>
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
              <label className={`${buttonSecondaryClassName} cursor-pointer`}>
                <Upload className="w-3.5 h-3.5" />
                <span>Import JSON</span>
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImport}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={resetToSeedData}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 text-sm font-medium text-rose-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Seed Data</span>
              </button>
            </div>
          </Surface>
        </div>
      </div>
    </div>
  );
}
