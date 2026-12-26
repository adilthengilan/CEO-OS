import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { useWorkspace } from '../../hooks/useWorkspace';
import { divisionLabel } from '../../utils/formatters';
import {
  fetchAuditActivity,
  fetchAuditEventDetail,
  fetchAuditEvents,
  type AuditActivityData,
  type AuditActorType,
  type AuditEventRecord,
  type AuditEventsResponse,
  type AuditOutcome,
  type AuditResourceType,
} from '../../services/api/auditApi';
import { ApiClientError } from '../../services/api/client';
import {
  buttonSecondaryClassName,
  Drawer,
  EmptyState,
  inputClassName,
  MetricBlock,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

type GovernanceTab = 'all' | 'ai' | 'workflow' | 'security';

const PAGE_SIZE = 25;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace('T', ' ').slice(0, 19) + 'Z';
}

function outcomeTone(outcome: AuditOutcome): {
  textClass: string;
  Icon: React.ComponentType<{ className?: string }>;
  label: string;
} {
  if (outcome === 'success') {
    return {
      textClass: 'text-emerald-400',
      Icon: CheckCircle2,
      label: 'success',
    };
  }
  if (outcome === 'denied') {
    return {
      textClass: 'text-amber-400',
      Icon: ShieldAlert,
      label: 'denied',
    };
  }
  return {
    textClass: 'text-rose-400',
    Icon: XCircle,
    label: 'failed',
  };
}

function summarizeChange(ev: AuditEventRecord): string {
  if (ev.previousStateSummary && ev.newStateSummary) {
    return `${ev.previousStateSummary} -> ${ev.newStateSummary}`;
  }
  if (ev.newStateSummary) return ev.newStateSummary;
  if (ev.reason) return ev.reason;
  if (ev.resourceId) return `Resource ${ev.resourceId}`;
  return 'Recorded in append-only store';
}

export function AuditGovernanceView() {
  const { verifiedIdentity } = useAuth();
  const { divisionScope, permissions } = useWorkspace();

  const canReadAudit =
    Boolean(permissions.canViewAudit) &&
    Boolean(verifiedIdentity?.permissions?.includes('audit:read'));

  const [activeTab, setActiveTab] = useState<GovernanceTab>('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<AuditOutcome | ''>('');
  const [resourceFilter, setResourceFilter] = useState<AuditResourceType | ''>('');
  const [actorTypeFilter, setActorTypeFilter] = useState<AuditActorType | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [offset, setOffset] = useState(0);

  const [eventsData, setEventsData] = useState<AuditEventsResponse | null>(null);
  const [activityData, setActivityData] = useState<AuditActivityData | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<AuditEventRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const loadGovernanceData = useCallback(async () => {
    if (!canReadAudit) {
      setEventsData(null);
      setActivityData(null);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      const [eventsRes, activityRes] = await Promise.all([
        fetchAuditEvents({
          divisionScope,
          search: appliedSearch || undefined,
          outcome: outcomeFilter || undefined,
          resourceType: resourceFilter || undefined,
          actorType: actorTypeFilter || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          limit: PAGE_SIZE,
          offset,
        }),
        fetchAuditActivity({
          divisionScope,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        }),
      ]);
      setEventsData(eventsRes);
      setActivityData(activityRes);
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load audit trail from backend.';
      setErrorMessage(message);
    } finally {
      setLoading(false);
    }
  }, [
    canReadAudit,
    divisionScope,
    appliedSearch,
    outcomeFilter,
    resourceFilter,
    actorTypeFilter,
    fromDate,
    toDate,
    offset,
  ]);

  useEffect(() => {
    void loadGovernanceData();
  }, [loadGovernanceData]);

  useEffect(() => {
    setOffset(0);
  }, [divisionScope, outcomeFilter, resourceFilter, actorTypeFilter, fromDate, toDate, appliedSearch]);

  const handleOpenDetail = async (event: AuditEventRecord) => {
    setSelectedEventId(event.eventId);
    setSelectedEvent(event);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const fresh = await fetchAuditEventDetail(event.eventId, divisionScope);
      setSelectedEvent(fresh);
    } catch (err) {
      setDetailError(
        err instanceof ApiClientError ? err.message : 'Unable to fetch immutable audit event.',
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setAppliedSearch('');
    setOutcomeFilter('');
    setResourceFilter('');
    setActorTypeFilter('');
    setFromDate('');
    setToDate('');
    setOffset(0);
  };

  if (!canReadAudit) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Audit & Governance Center"
          subtitle={`Restricted governance observability for ${divisionLabel(divisionScope)}.`}
        />
        <Surface className="p-6">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-slate-100">
                Access Restricted — Owner / CEO Role Required
              </h2>
              <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
                The current verified session role (
                <span className="font-mono text-slate-200">{verifiedIdentity?.role ?? 'unknown'}</span>
                ) does not hold the <span className="font-mono text-slate-200">audit:read</span>{' '}
                permission. Backend governance endpoints enforce fail-closed RBAC isolation and
                record unauthorized access attempts.
              </p>
            </div>
          </div>
        </Surface>
      </div>
    );
  }

  const displayedEvents: AuditEventRecord[] =
    activeTab === 'all'
      ? (eventsData?.events ?? [])
      : activeTab === 'ai'
        ? (activityData?.aiActivity ?? [])
        : activeTab === 'workflow'
          ? (activityData?.workflowApprovals ?? [])
          : (activityData?.securityEvents ?? []);

  const summary = activityData?.summary;
  const integrity = activityData?.integrity;
  const securityCount = (summary?.deniedEventsCount ?? 0) + (summary?.failedEventsCount ?? 0);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Audit & Governance Center"
        subtitle={`Append-only accountability ledger for ${divisionLabel(divisionScope)} · Storage: IN_MEMORY_DEMO_AUDIT · Firestore disconnected · Autonomous execution disabled.`}
        actions={
          <button
            type="button"
            onClick={() => void loadGovernanceData()}
            disabled={loading}
            className={buttonSecondaryClassName}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        }
      />

      {/* Governance Metrics Strip */}
      <Surface className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
        <MetricBlock
          label="Scoped Audit Events"
          value={summary ? String(summary.totalEvents) : '0'}
          context="Bounded in-memory ledger (max 1,000)"
          tone="accent"
        />
        <MetricBlock
          label="AI Activity Events"
          value={String(summary?.aiEventsCount ?? activityData?.aiActivity.length ?? 0)}
          context="Draft proposals & consultations"
          tone="neutral"
        />
        <MetricBlock
          label="Workflow Approvals"
          value={String(
            summary?.workflowApprovalEventsCount ?? activityData?.workflowApprovals.length ?? 0,
          )}
          context="Human governance decisions"
          tone="good"
        />
        <MetricBlock
          label="Security & Integrity"
          value={integrity ? (integrity.valid ? 'VERIFIED' : 'ALERT') : 'CHECKING'}
          context={`${securityCount} denied/failed · ${integrity?.checkedCount ?? 0} hashes verified`}
          tone={integrity && !integrity.valid ? 'bad' : securityCount > 0 ? 'warn' : 'good'}
        />
      </Surface>

      {/* Integrity Warning if Tamper Detected */}
      {integrity && !integrity.valid && (
        <Surface className="p-4 border-rose-500/40">
          <div className="flex items-start gap-3 text-rose-400">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              Integrity check flagged {integrity.invalidEventIds.length} modified audit record(s):{' '}
              <span className="font-mono">{integrity.invalidEventIds.join(', ')}</span>
            </div>
          </div>
        </Surface>
      )}

      {/* Segmented View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07]">
          {(
            [
              ['all', `All Events (${eventsData?.total ?? 0})`],
              ['ai', `AI Activity (${activityData?.aiActivity.length ?? 0})`],
              ['workflow', `Workflow Approvals (${activityData?.workflowApprovals.length ?? 0})`],
              ['security', `Security Events (${activityData?.securityEvents.length ?? 0})`],
            ] as [GovernanceTab, string][]
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`px-3.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                activeTab === tabKey
                  ? 'bg-[#1456FF] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-400">
          {summary?.latestEventAt ? `Latest: ${formatTimestamp(summary.latestEventAt)}` : 'No events recorded yet'}
        </div>
      </div>

      {/* Filters (Active on All Events view) */}
      {activeTab === 'all' && (
        <Surface className="p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAppliedSearch(search.trim());
              }}
              className="lg:col-span-2 flex gap-2"
            >
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search action, actor, resource, requestId..."
                className={inputClassName}
                aria-label="Search audit events"
              />
              <button type="submit" className={buttonSecondaryClassName}>
                Filter
              </button>
            </form>

            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as AuditOutcome | '')}
              className={inputClassName}
              aria-label="Filter by outcome"
            >
              <option value="">All outcomes</option>
              <option value="success">success</option>
              <option value="denied">denied</option>
              <option value="failed">failed</option>
            </select>

            <select
              value={resourceFilter}
              onChange={(e) => setResourceFilter(e.target.value as AuditResourceType | '')}
              className={inputClassName}
              aria-label="Filter by resource type"
            >
              <option value="">All resources</option>
              <option value="auth">auth</option>
              <option value="authorization">authorization</option>
              <option value="intelligence">intelligence</option>
              <option value="workforce">workforce</option>
              <option value="workflow">workflow</option>
              <option value="approval">approval</option>
              <option value="task">task</option>
              <option value="goal">goal</option>
              <option value="strategy">strategy</option>
              <option value="audit">audit</option>
            </select>

            <select
              value={actorTypeFilter}
              onChange={(e) => setActorTypeFilter(e.target.value as AuditActorType | '')}
              className={inputClassName}
              aria-label="Filter by actor type"
            >
              <option value="">All actor types</option>
              <option value="human">human</option>
              <option value="AI">AI</option>
              <option value="system">system</option>
            </select>

            <button
              type="button"
              onClick={handleResetFilters}
              className={buttonSecondaryClassName}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <label className="flex items-center gap-2">
              <span>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-md bg-[#0B0E14] border border-white/[0.1] px-2.5 py-1 text-xs text-slate-200"
              />
            </label>
            <label className="flex items-center gap-2">
              <span>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-md bg-[#0B0E14] border border-white/[0.1] px-2.5 py-1 text-xs text-slate-200"
              />
            </label>
          </div>
        </Surface>
      )}

      {/* Error State */}
      {errorMessage && (
        <Surface className="p-5 border-rose-500/40">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-rose-400">Audit Query Failed</div>
              <p className="text-xs text-slate-300">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadGovernanceData()}
              className={buttonSecondaryClassName}
            >
              Retry
            </button>
          </div>
        </Surface>
      )}

      {/* Events Table */}
      {!errorMessage && displayedEvents.length === 0 && !loading ? (
        <EmptyState
          title="No matching audit events"
          description="No real backend events match the selected organization, division, or filter criteria yet."
          action={
            activeTab === 'all' ? (
              <button type="button" onClick={handleResetFilters} className={buttonSecondaryClassName}>
                Clear Filters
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
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-3">Actor &amp; Role</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Resource</th>
                  <th className="py-2.5 px-3">Division</th>
                  <th className="py-2.5 px-3">Outcome</th>
                  <th className="py-2.5 px-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[12px]">
                {displayedEvents.map((ev) => {
                  const tone = outcomeTone(ev.outcome);
                  const OutcomeIcon = tone.Icon;
                  return (
                    <tr
                      key={ev.eventId}
                      onClick={() => void handleOpenDetail(ev)}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {formatTimestamp(ev.timestamp)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-slate-200 font-medium">{ev.actorId}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {ev.actorRole} · {ev.actorType}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-100 whitespace-nowrap">
                        {ev.action}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-slate-300">{ev.resourceType}</div>
                        {ev.resourceId && (
                          <div className="text-[11px] text-slate-500 font-mono truncate max-w-[150px]">
                            {ev.resourceId}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                        {divisionLabel(ev.divisionScope)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 font-medium ${tone.textClass}`}>
                          <OutcomeIcon className="w-3.5 h-3.5" />
                          <span>{tone.label}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 max-w-xs truncate">
                        {summarizeChange(ev)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          {activeTab === 'all' && eventsData && (
            <div className="px-4 py-3 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
              <span className="font-mono tabular-nums">
                Showing {eventsData.total === 0 ? 0 : eventsData.offset + 1}–
                {eventsData.offset + eventsData.events.length} of {eventsData.total} events
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={offset === 0 || loading}
                  onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                  className={buttonSecondaryClassName}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={!eventsData.hasMore || loading}
                  onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                  className={buttonSecondaryClassName}
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </Surface>
      )}

      {/* Immutable Event Detail Drawer */}
      <Drawer
        open={Boolean(selectedEventId)}
        title={selectedEvent?.action ?? 'Audit Event Detail'}
        subtitle={
          selectedEvent
            ? `${selectedEvent.eventId} · ${selectedEvent.storageMode}`
            : undefined
        }
        onClose={() => {
          setSelectedEventId(null);
          setSelectedEvent(null);
          setDetailError(null);
        }}
      >
        {detailLoading && (
          <div className="text-xs text-slate-400 pb-3">Refreshing event from backend...</div>
        )}
        {detailError && (
          <div className="text-xs text-rose-400 pb-3">{detailError}</div>
        )}
        {selectedEvent && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-md bg-[#131822] border border-white/[0.07]">
              <div>
                <div className="text-slate-500">Event ID</div>
                <div className="font-mono text-slate-200 mt-0.5 break-all">
                  {selectedEvent.eventId}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Timestamp</div>
                <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                  {formatTimestamp(selectedEvent.timestamp)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Actor</div>
                <div className="font-mono text-slate-200 mt-0.5">
                  {selectedEvent.actorId} · {selectedEvent.actorRole} ({selectedEvent.actorType})
                </div>
              </div>
              <div>
                <div className="text-slate-500">Outcome &amp; Source</div>
                <div className="font-mono text-slate-200 mt-0.5">
                  {selectedEvent.outcome} · {selectedEvent.source}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Organization &amp; Division</div>
                <div className="font-mono text-slate-200 mt-0.5">
                  {selectedEvent.organizationId} · {selectedEvent.divisionScope}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Resource</div>
                <div className="font-mono text-slate-200 mt-0.5 break-all">
                  {selectedEvent.resourceType}
                  {selectedEvent.resourceId ? ` · ${selectedEvent.resourceId}` : ''}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Request ID</div>
                <div className="font-mono text-slate-300 mt-0.5 break-all">
                  {selectedEvent.requestId}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Correlation ID</div>
                <div className="font-mono text-slate-300 mt-0.5 break-all">
                  {selectedEvent.correlationId}
                </div>
              </div>
            </div>

            {(selectedEvent.previousStateSummary || selectedEvent.newStateSummary) && (
              <div className="p-3.5 rounded-md bg-[#131822] border border-white/[0.07] space-y-2">
                <div className="text-slate-400 font-medium">State Transition</div>
                {selectedEvent.previousStateSummary && (
                  <div>
                    <span className="text-slate-500">Before: </span>
                    <span className="font-mono text-slate-300">
                      {selectedEvent.previousStateSummary}
                    </span>
                  </div>
                )}
                {selectedEvent.newStateSummary && (
                  <div>
                    <span className="text-slate-500">After: </span>
                    <span className="font-mono text-slate-200">
                      {selectedEvent.newStateSummary}
                    </span>
                  </div>
                )}
              </div>
            )}

            {selectedEvent.reason && (
              <div className="p-3.5 rounded-md bg-[#131822] border border-white/[0.07] space-y-1">
                <div className="text-slate-400 font-medium">Reason / Note</div>
                <div className="text-slate-200 leading-relaxed">{selectedEvent.reason}</div>
              </div>
            )}

            {selectedEvent.metadata && Object.keys(selectedEvent.metadata).length > 0 && (
              <div className="p-3.5 rounded-md bg-[#131822] border border-white/[0.07] space-y-2">
                <div className="text-slate-400 font-medium">Sanitized Metadata</div>
                <div className="divide-y divide-white/[0.05]">
                  {Object.entries(selectedEvent.metadata).map(([k, v]) => (
                    <div key={k} className="py-1.5 flex items-center justify-between gap-4">
                      <span className="font-mono text-slate-400">{k}</span>
                      <span className="font-mono text-slate-200 break-all text-right">
                        {String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="p-3.5 rounded-md bg-[#131822] border border-white/[0.07] space-y-1">
              <div className="flex items-center gap-1.5 text-slate-400 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>SHA-256 Integrity Digest</span>
              </div>
              <div className="font-mono text-[11px] text-slate-400 break-all">
                {selectedEvent.integrityHash}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
