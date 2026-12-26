import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  testIntegrationConnection,
  type IntegrationCategory,
  type IntegrationHealthReport,
  type IntegrationProviderItem,
  type IntegrationStatus,
  type IntegrationStatusSummary,
} from '../../services/api/integrationsApi';
import type { DivisionScope } from '../../types/domain';
import {
  Drawer,
  EmptyState,
  Surface,
  buttonGhostClassName,
  buttonSecondaryClassName,
} from '../../components/ui/Primitives';

const CATEGORY_LABELS: Record<IntegrationCategory | 'all', string> = {
  all: 'All Categories',
  communication: 'Communication',
  productivity: 'Productivity',
  business_operations: 'Business Operations',
  automation: 'Automation',
};

function statusTextTone(status: IntegrationStatus): string {
  switch (status) {
    case 'AVAILABLE':
      return 'text-[#5B8CFF]';
    case 'CONNECTED':
      return 'text-emerald-400';
    case 'CONFIGURATION_REQUIRED':
      return 'text-amber-400';
    case 'ERROR':
      return 'text-rose-400';
    case 'DISABLED':
      return 'text-slate-500';
    default:
      return 'text-slate-300';
  }
}

export function IntegrationCenterPanel({
  providers,
  summary,
  divisionScope,
  canTest,
  loading,
  error,
  onRefresh,
}: {
  providers: IntegrationProviderItem[];
  summary: IntegrationStatusSummary | null;
  divisionScope: DivisionScope;
  canTest: boolean;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState<IntegrationCategory | 'all'>('all');
  const [selectedProvider, setSelectedProvider] = useState<IntegrationProviderItem | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testReports, setTestReports] = useState<Record<string, IntegrationHealthReport>>({});
  const [testError, setTestError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (categoryFilter === 'all') return providers;
    return providers.filter((p) => p.category === categoryFilter);
  }, [providers, categoryFilter]);

  const handleSimulatedTest = async (providerId: string) => {
    setTestingId(providerId);
    setTestError(null);
    try {
      const report = await testIntegrationConnection(providerId, divisionScope);
      setTestReports((prev) => ({ ...prev, [providerId]: report }));
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Simulated test failed.');
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Honest summary strip */}
      <Surface className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06]">
        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500">Catalog Providers</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-100">
            {summary?.totalProviders ?? providers.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Sandbox adapter contracts</div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500">Live Connected</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-100">
            0
          </div>
          <div className="mt-0.5 text-xs text-amber-400">NOT_CONNECTED · Disconnected</div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500">Configuration Required</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-100">
            {summary?.countsByStatus?.CONFIGURATION_REQUIRED ?? 0}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Server vault deferred</div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500">Execution Mode</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#5B8CFF]">
            DRY_RUN
          </div>
          <div className="mt-0.5 text-xs text-slate-400">SIMULATED · Zero outbound HTTP</div>
        </div>
      </Surface>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0E121A] border border-white/[0.07]">
          {(['all', 'communication', 'productivity', 'business_operations', 'automation'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#1456FF] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ),
          )}
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className={buttonSecondaryClassName}
          disabled={loading}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Catalog
        </button>
      </div>

      {(error || testError) && (
        <Surface className="px-4 py-3 text-xs text-rose-300 border-rose-500/25">
          {error ?? testError}
        </Surface>
      )}

      {loading && providers.length === 0 ? (
        <Surface className="p-6 space-y-3">
          <div className="h-5 w-48 bg-white/[0.05] rounded animate-pulse" />
          <div className="h-10 w-full bg-white/[0.04] rounded animate-pulse" />
          <div className="h-10 w-full bg-white/[0.04] rounded animate-pulse" />
        </Surface>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No providers match this category"
          description="Select another integration category or refresh the catalog."
        />
      ) : (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Provider</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Capabilities</th>
                  <th className="py-3 px-3">Divisions</th>
                  <th className="py-3 px-3">Health</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {filtered.map((provider) => {
                  const report = testReports[provider.providerId];
                  const isTesting = testingId === provider.providerId;
                  return (
                    <tr key={provider.providerId} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 max-w-xs">
                        <div className="font-medium text-slate-100">{provider.name}</div>
                        <div className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                          {provider.description}
                        </div>
                        {provider.vendorExamples && provider.vendorExamples.length > 0 && (
                          <div className="text-[11px] text-slate-500 mt-1">
                            Adapter slot: {provider.vendorExamples.join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-400 whitespace-nowrap">
                        {CATEGORY_LABELS[provider.category]}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className={`text-xs font-medium ${statusTextTone(provider.connection.status)}`}>
                          {provider.connection.status}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          SIMULATED · {provider.authMethod}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-300 font-mono tabular-nums whitespace-nowrap">
                        {provider.capabilities.length} ops
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-400 whitespace-nowrap">
                        {provider.supportedDivisions.includes('adziink') &&
                        provider.supportedDivisions.includes('tamkin_express')
                          ? 'Adziink · Tamkin'
                          : provider.supportedDivisions.join(', ')}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-400 max-w-[190px]">
                        {report ? (
                          <div>
                            <div className="text-slate-200 font-medium">
                              {report.mode} · {report.healthStatus}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              0 external calls
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div>{provider.connection.healthStatus}</div>
                            <div className="text-[11px] text-slate-500">Credentials disconnected</div>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedProvider(provider)}
                            className={buttonGhostClassName}
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            disabled={!canTest || isTesting}
                            onClick={() => handleSimulatedTest(provider.providerId)}
                            className={buttonSecondaryClassName}
                            title={
                              canTest
                                ? 'Run local simulated adapter health check'
                                : 'Manager, Department Lead, CEO, or Owner role required'
                            }
                          >
                            {isTesting ? 'Testing…' : 'Test Simulated'}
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

      {/* Provider detail drawer */}
      <Drawer
        open={Boolean(selectedProvider)}
        title={selectedProvider?.name ?? 'Provider Details'}
        subtitle={
          selectedProvider
            ? `${selectedProvider.connection.status} · SIMULATED · Live API disconnected`
            : undefined
        }
        onClose={() => setSelectedProvider(null)}
        footer={
          selectedProvider && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                Credentials stay server-side only (never in VITE_ env).
              </span>
              <button
                type="button"
                disabled={!canTest || testingId === selectedProvider.providerId}
                onClick={() => handleSimulatedTest(selectedProvider.providerId)}
                className={buttonSecondaryClassName}
              >
                {testingId === selectedProvider.providerId
                  ? 'Running…'
                  : 'Run Simulated Check'}
              </button>
            </div>
          )
        }
      >
        {selectedProvider && (
          <div className="space-y-6 text-sm">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-400">Overview</div>
              <p className="text-slate-200 leading-relaxed">{selectedProvider.description}</p>
              <div className="text-xs text-slate-500 pt-1">
                Status: {selectedProvider.connection.status} · Auth: {selectedProvider.authMethod} ·
                Storage: {selectedProvider.credentialRequirements.storageBoundary}
              </div>
            </div>

            <div className="border-t border-white/[0.07] pt-5 space-y-2.5">
              <div className="text-xs font-medium text-slate-400">
                Standardized Capabilities (SIMULATED / DRY_RUN Only)
              </div>
              <div className="divide-y divide-white/[0.06]">
                {selectedProvider.capabilities.map((cap) => (
                  <div key={cap.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-100">{cap.name}</span>
                      <span className="text-[11px] font-mono text-amber-400 whitespace-nowrap">
                        {cap.approvalRequired ? 'APPROVAL_REQUIRED' : 'READ_ONLY'} · SIMULATED
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{cap.description}</p>
                    <div className="text-[11px] text-slate-500 font-mono">
                      op: {cap.operation} · risk: {cap.riskLevel} · scopes:{' '}
                      {cap.requiredScopes.join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-white/[0.07] pt-5 space-y-2">
              <div className="text-xs font-medium text-slate-400">
                Configuration Requirements (Deferred)
              </div>
              <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                {selectedProvider.configurationRequirements.map((req) => (
                  <li key={req}>{req}</li>
                ))}
              </ul>
            </div>

            {testReports[selectedProvider.providerId] && (
              <div className="border-t border-white/[0.07] pt-5 space-y-1.5">
                <div className="text-xs font-medium text-slate-400">
                  Latest Simulated Test Result
                </div>
                <div className="text-xs text-emerald-400 font-medium">
                  {testReports[selectedProvider.providerId].mode} ·{' '}
                  {testReports[selectedProvider.providerId].healthStatus}
                </div>
                <p className="text-xs text-slate-300">
                  {testReports[selectedProvider.providerId].summary}
                </p>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  Checked {new Date(testReports[selectedProvider.providerId].checkedAt).toLocaleString()} ·
                  liveApiReachable: false · credentialConnected: false
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
