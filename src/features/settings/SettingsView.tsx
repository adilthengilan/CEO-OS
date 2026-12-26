import React, { useEffect, useState } from 'react';
import { Download, KeyRound, LogOut, RefreshCw, RotateCcw, ShieldAlert, ShieldCheck, Upload } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { useWorkspace } from '../../hooks/useWorkspace';
import { ROLE_PERMISSIONS } from '../../config/permissions';
import { fetchBackendHealth } from '../../services/api/healthApi';
import {
  fetchAIProviderStatus,
  fetchAIUsageSummary,
  type AIProviderStatusResponse,
  type AIUsageSummaryResponse,
} from '../../services/api/aiStatusApi';
import type { BackendHealthStatus } from '../../types/domain';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  FieldLabel,
  inputClassName,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

export function SettingsView() {
  const {
    state,
    permissions,
    updateAnnualTarget,
    resetToSeedData,
    exportStateJson,
    importStateJson,
    showToast,
  } = useWorkspace();
  const {
    verifiedIdentity,
    localDevEnabled,
    localDevProfiles,
    signInLocalDev,
    sendPasswordReset,
    signOut,
    refreshIdentity,
    isBusy,
  } = useAuth();
  const isLocalDevAuth = verifiedIdentity?.authMode === 'LOCAL_DEVELOPMENT_AUTH';

  const [targetInput, setTargetInput] = useState(String(state.profile.annualRevenueTarget));
  const [health, setHealth] = useState<BackendHealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<AIProviderStatusResponse | null>(null);
  const [aiUsage, setAiUsage] = useState<AIUsageSummaryResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  useEffect(() => {
    setTargetInput(String(state.profile.annualRevenueTarget));
  }, [state.profile.annualRevenueTarget]);

  const checkBackend = async () => {
    setCheckingHealth(true);
    setHealthError(null);
    setAiError(null);
    try {
      const res = await fetchBackendHealth();
      setHealth(res);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Unable to reach /api/health');
    }
    try {
      const [statusRes, usageRes] = await Promise.all([
        fetchAIProviderStatus(),
        fetchAIUsageSummary(),
      ]);
      setAiStatus(statusRes);
      setAiUsage(usageRes);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI status endpoints');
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

  const handleResetPassword = async () => {
    if (!verifiedIdentity?.email) {
      showToast('No verified email address found on your account.', 'warn');
      return;
    }
    await sendPasswordReset(verifiedIdentity.email);
    showToast(`Password reset email sent to ${verifiedIdentity.email}.`, 'success');
  };

  const activeRoleMeta = verifiedIdentity
    ? ROLE_PERMISSIONS[verifiedIdentity.role]
    : ROLE_PERMISSIONS.analyst;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Settings"
        subtitle="Workspace objectives, server-verified Firebase Authentication & RBAC identity, backend readiness, and browser seed data controls."
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Target & Verified Identity Panel */}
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
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Verified Identity &amp; RBAC Claims
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isLocalDevAuth
                    ? 'Server-generated local development identity (LOCAL_DEVELOPMENT_AUTH). Role, organization, and division permissions are enforced by the backend RBAC layer; Firebase Authentication and Firestore remain disconnected.'
                    : 'Authoritative role, organization, and division claims verified server-side from your Firebase ID token. Roles cannot be switched or self-assigned from the browser.'}
                </p>
              </div>
              {isLocalDevAuth ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded border bg-amber-500/12 border-amber-500/30 text-amber-300 shrink-0">
                  <ShieldAlert className="w-3 h-3" />
                  <span>LOCAL_DEVELOPMENT_AUTH</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded border bg-emerald-500/12 border-emerald-500/30 text-emerald-300 shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                  <span>VERIFIED</span>
                </span>
              )}
            </div>

            {verifiedIdentity && (
              <dl className="rounded-md bg-[#0B0E14] border border-white/[0.07] divide-y divide-white/[0.06] text-xs px-4">
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">Authentication Mode</dt>
                  <dd
                    className={`font-mono ${
                      isLocalDevAuth ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {verifiedIdentity.authMode}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">Account Email</dt>
                  <dd className="font-mono text-slate-200">{verifiedIdentity.email ?? '—'}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">
                    {isLocalDevAuth ? 'Development Actor ID' : 'Firebase UID'}
                  </dt>
                  <dd className="font-mono text-slate-300 truncate max-w-[260px]">
                    {verifiedIdentity.uid}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">Organization ID</dt>
                  <dd className="font-mono text-slate-100">{verifiedIdentity.organizationId}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">Verified Role</dt>
                  <dd className="text-slate-100 font-medium">
                    {activeRoleMeta.label}{' '}
                    <span className="font-mono text-[11px] text-slate-400">
                      ({verifiedIdentity.role})
                    </span>
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">Authorized Divisions</dt>
                  <dd className="font-mono text-slate-200">
                    {verifiedIdentity.allowedDivisions.join(', ')}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">Account Status</dt>
                  <dd className="font-mono text-emerald-400">{verifiedIdentity.accountStatus}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-400">Effective Backend Permissions</dt>
                  <dd className="font-mono text-[11px] text-slate-300 text-right max-w-xs">
                    {verifiedIdentity.permissions.join(', ')}
                  </dd>
                </div>
              </dl>
            )}

            <p className="text-xs text-slate-400">{activeRoleMeta.description}</p>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void refreshIdentity()}
                className={buttonSecondaryClassName}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                <span>Refresh Claims</span>
              </button>
              {!isLocalDevAuth && (
                <button
                  type="button"
                  disabled={isBusy || !verifiedIdentity?.email}
                  onClick={() => void handleResetPassword()}
                  className={buttonSecondaryClassName}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Send Password Reset</span>
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 text-sm font-medium text-rose-300 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>

            {isLocalDevAuth && localDevEnabled && localDevProfiles.length > 0 && (
              <div className="pt-5 mt-5 border-t border-white/[0.07] space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Switch Local Development Test Role
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Issues a fresh server-signed <span className="font-mono">LOCAL_DEVELOPMENT_AUTH</span>{' '}
                    session token for the selected profile and revokes the previous token.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {localDevProfiles.map((profile) => {
                    const isActive = profile.uid === verifiedIdentity?.uid;
                    return (
                      <button
                        key={profile.profileId}
                        type="button"
                        disabled={isBusy || isActive}
                        onClick={() => void signInLocalDev(profile.profileId)}
                        className={`text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                          isActive
                            ? 'bg-[#1456FF]/15 border-[#1456FF]/50 text-slate-100'
                            : 'bg-[#0B0E14] border-white/[0.08] hover:border-white/20 text-slate-300 cursor-pointer'
                        } disabled:opacity-75`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{profile.displayName}</span>
                          <span className="font-mono text-[10px] text-amber-300">
                            {profile.role}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                          {isActive ? 'Active Session' : profile.allowedDivisions.join(', ')}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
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
                  <dt className="text-slate-400">Firebase Authentication</dt>
                  <dd
                    className={
                      health.capabilities.authProviderConfigured
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }
                  >
                    {health.capabilities.authProviderConfigured
                      ? 'Configured (Verified)'
                      : 'Disconnected'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Local Dev Auth</dt>
                  <dd
                    className={
                      health.capabilities.localDevAuthEnabled
                        ? 'font-mono text-amber-300'
                        : 'text-slate-400'
                    }
                  >
                    {health.capabilities.localDevAuthEnabled
                      ? 'Enabled (LOCAL_DEVELOPMENT_AUTH)'
                      : 'Disabled (Fail Closed)'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">AI Orchestration Key</dt>
                  <dd className="text-slate-200">
                    {health.capabilities.aiOrchestrationKeyPresent ? 'Present (Server)' : 'Not Set'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Autonomous Execution</dt>
                  <dd className="text-amber-400">Disabled (Planning Only)</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Persistence Layer</dt>
                  <dd className="text-slate-200">In-Memory / Local Seed (Firestore Disconnected)</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Organization</dt>
                  <dd className="font-mono text-slate-200">
                    {health.organizationId ?? 'Adziink Group'}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="text-xs text-slate-500">Checking backend health...</div>
            )}
          </Surface>

          <Surface className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100">AI Provider Status</h2>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  aiError || aiStatus?.status === 'misconfigured'
                    ? 'bg-rose-500/12 border-rose-500/30 text-rose-300'
                    : !aiStatus
                      ? 'bg-slate-800 border-white/[0.08] text-slate-400'
                      : aiStatus.activeProvider === 'groq'
                        ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                        : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                }`}
              >
                {aiError
                  ? 'UNAVAILABLE'
                  : !aiStatus
                    ? 'CHECKING...'
                    : aiStatus.status === 'misconfigured'
                      ? 'MISCONFIGURED'
                      : aiStatus.activeProvider === 'groq'
                        ? 'LIVE_AI (GROQ)'
                        : 'DEMO_AI (MOCK)'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Configured exclusively via server environment variables. API keys are never accepted or stored in the browser.
            </p>

            {aiError ? (
              <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-3">
                {aiError}
              </div>
            ) : aiStatus ? (
              <dl className="divide-y divide-white/[0.06] text-xs">
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Active Provider</dt>
                  <dd className="font-mono text-slate-200">{aiStatus.activeProvider}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Active Model</dt>
                  <dd className="font-mono text-slate-200">{aiStatus.model ?? '—'}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Groq API Key</dt>
                  <dd className={aiStatus.groqKeyConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                    {aiStatus.groqKeyConfigured ? 'Configured (Server)' : 'Not Set'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Connectivity Mode</dt>
                  <dd className="font-mono text-slate-200">{aiStatus.apiConnectivity ?? '—'}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Fallback to Mock</dt>
                  <dd className="text-slate-200">
                    {aiStatus.fallbackEnabled ? 'Enabled (Explicit)' : 'Disabled (Fail Closed)'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-slate-400">Tool Calling / MCP</dt>
                  <dd className="text-emerald-400">Disabled</dd>
                </div>
                {aiStatus.message && (
                  <div className="py-2 text-rose-300">{aiStatus.message}</div>
                )}
              </dl>
            ) : (
              <div className="text-xs text-slate-500">Checking AI provider status...</div>
            )}

            {aiUsage && (
              <div className="pt-3 border-t border-white/[0.06] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Usage Summary (Metadata Only · {aiUsage.fallbackCount} Fallbacks)
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded bg-[#0B0E14] border border-white/[0.06] p-2">
                    <div className="text-[10px] text-slate-500">Requests</div>
                    <div className="font-mono text-slate-100 mt-0.5">
                      {aiUsage.totalRequests} ({aiUsage.failedRequests} err)
                    </div>
                  </div>
                  <div className="rounded bg-[#0B0E14] border border-white/[0.06] p-2">
                    <div className="text-[10px] text-slate-500">Tokens</div>
                    <div className="font-mono text-slate-100 mt-0.5">
                      {aiUsage.totalTokens.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded bg-[#0B0E14] border border-white/[0.06] p-2">
                    <div className="text-[10px] text-slate-500">Avg Latency</div>
                    <div className="font-mono text-slate-100 mt-0.5">
                      {aiUsage.averageLatencyMs}ms
                    </div>
                  </div>
                </div>
              </div>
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
