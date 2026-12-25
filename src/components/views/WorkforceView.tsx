import React, { useMemo, useState } from 'react';
import { Bot, Plus, Search, UserCheck } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type {
  AgentProfile,
  AgentStatus,
  AgentType,
  DepartmentId,
  DivisionId,
} from '../../types/domain';
import {
  agentStatusLabel,
  departmentLabel,
  divisionLabel,
  matchesDivisionScope,
  semanticTextClass,
} from '../../utils/formatters';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  Drawer,
  EmptyState,
  FieldLabel,
  inputClassName,
  SectionHeader,
  Surface,
} from '../ui/Primitives';

export function WorkforceView() {
  const { state, divisionScope, permissions, createAgent, updateAgent, deleteAgent } =
    useWorkspace();

  const [typeFilter, setTypeFilter] = useState<'all' | AgentType>('all');
  const [query, setQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<AgentProfile | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<AgentType>('ai');
  const [roleTitle, setRoleTitle] = useState('');
  const [division, setDivision] = useState<DivisionId | 'shared'>('shared');
  const [departmentId, setDepartmentId] = useState<DepartmentId>('sales');
  const [status, setStatus] = useState<AgentStatus>('draft');
  const [roleDescription, setRoleDescription] = useState('');
  const [capabilitiesText, setCapabilitiesText] = useState('');
  const [autonomyTier, setAutonomyTier] = useState<'manual_approval' | 'draft_only' | 'human_led'>(
    'manual_approval',
  );
  const [demoKpiLabel, setDemoKpiLabel] = useState('');
  const [demoKpiValue, setDemoKpiValue] = useState('');

  const openCreate = () => {
    setSelectedAgent(null);
    setName('');
    setType('ai');
    setRoleTitle('');
    setDivision(divisionScope === 'all' ? 'shared' : divisionScope);
    setDepartmentId('sales');
    setStatus('draft');
    setRoleDescription('');
    setCapabilitiesText('');
    setAutonomyTier('manual_approval');
    setDemoKpiLabel('Target SLA');
    setDemoKpiValue('TBD');
    setDrawerOpen(true);
  };

  const openEdit = (agent: AgentProfile) => {
    setSelectedAgent(agent);
    setName(agent.name);
    setType(agent.type);
    setRoleTitle(agent.roleTitle);
    setDivision(agent.division);
    setDepartmentId(agent.departmentId);
    setStatus(agent.status);
    setRoleDescription(agent.roleDescription);
    setCapabilitiesText(agent.capabilities.join(', '));
    setAutonomyTier(agent.autonomyTier);
    setDemoKpiLabel(agent.demoKpiLabel);
    setDemoKpiValue(agent.demoKpiValue);
    setDrawerOpen(true);
  };

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.agents.filter((a) => {
      if (!matchesDivisionScope(a.division, divisionScope)) return false;
      if (typeFilter !== 'all' && a.type !== typeFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.roleTitle.toLowerCase().includes(q) ||
        departmentLabel(a.departmentId).toLowerCase().includes(q)
      );
    });
  }, [state.agents, divisionScope, typeFilter, query]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !roleTitle.trim()) return;
    const payload = {
      name: name.trim(),
      type,
      roleTitle: roleTitle.trim(),
      division,
      departmentId,
      status: type === 'human' ? ('active_human' as const) : status,
      roleDescription: roleDescription.trim(),
      capabilities: capabilitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      modelSlot: type === 'human' ? 'Human Executive' : 'Phase 2 · Backend Orchestrated',
      autonomyTier: type === 'human' ? ('human_led' as const) : autonomyTier,
      demoKpiLabel: demoKpiLabel.trim() || 'Target Metric',
      demoKpiValue: demoKpiValue.trim() || 'TBD',
    };
    if (selectedAgent) {
      updateAgent(selectedAgent.id, payload);
    } else {
      createAgent(payload);
    }
    setDrawerOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="AI Workforce"
        subtitle="Agent directory and profile inspector across Adziink and Tamkin Express. AI entries are blueprint specifications — agents are NOT executing live work."
        actions={
          <button
            type="button"
            onClick={openCreate}
            disabled={!permissions.canCreateAgents}
            className={buttonPrimaryClassName}
          >
            <Plus className="w-4 h-4" />
            <span>Add Profile</span>
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07] self-start">
          {([
            ['all', 'All'],
            ['ai', 'AI Agent Specs'],
            ['human', 'Human Team'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
                typeFilter === key ? 'bg-[#181F2C] text-white' : 'text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search agent or role..."
            className={`${inputClassName} pl-8 sm:w-60`}
          />
        </div>
      </div>

      {filteredAgents.length === 0 ? (
        <EmptyState
          title="No profiles in this scope"
          description="Adjust division or search filters."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAgents.map((agent) => {
            const statusTone =
              agent.status === 'active_human'
                ? 'good'
                : agent.status === 'configured'
                  ? 'accent'
                  : agent.status === 'paused'
                    ? 'warn'
                    : 'neutral';
            return (
              <Surface key={agent.id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 border ${
                        agent.type === 'ai'
                          ? 'bg-[#1456FF]/12 border-[#1456FF]/35 text-[#5B8CFF]'
                          : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                      }`}
                    >
                      {agent.type === 'ai' ? (
                        <Bot className="w-4 h-4" />
                      ) : (
                        <UserCheck className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-100 truncate">
                        {agent.name}
                      </h3>
                      <p className="text-xs text-slate-400 truncate">{agent.roleTitle}</p>
                    </div>
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2">
                    <span>{divisionLabel(agent.division)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{departmentLabel(agent.departmentId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={semanticTextClass(statusTone)}>
                      {agentStatusLabel(agent.status)}
                    </span>
                  </div>
                  <p className="text-[13px] text-slate-300 leading-relaxed line-clamp-3">
                    {agent.roleDescription}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    {agent.demoKpiLabel}:{' '}
                    <span className="font-mono text-slate-200">{agent.demoKpiValue}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => openEdit(agent)}
                    className="text-[#5B8CFF] hover:text-blue-300 font-medium cursor-pointer"
                  >
                    Inspect
                  </button>
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      <Drawer
        open={drawerOpen}
        title={selectedAgent ? `Profile · ${selectedAgent.name}` : 'Create Workforce Profile'}
        subtitle="Specifications only — no autonomous AI agents are executing."
        onClose={() => setDrawerOpen(false)}
        footer={
          <div className="flex items-center justify-between gap-2">
            <div>
              {selectedAgent && permissions.canCreateAgents && (
                <button
                  type="button"
                  onClick={() => {
                    deleteAgent(selectedAgent.id);
                    setDrawerOpen(false);
                  }}
                  className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className={buttonSecondaryClassName}
              >
                Close
              </button>
              {permissions.canCreateAgents && (
                <button type="submit" form="agent-form" className={buttonPrimaryClassName}>
                  Save
                </button>
              )}
            </div>
          </div>
        }
      >
        <form id="agent-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="agt-name">Name</FieldLabel>
              <input
                id="agt-name"
                required
                disabled={!permissions.canCreateAgents}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel htmlFor="agt-type">Type</FieldLabel>
              <select
                id="agt-type"
                disabled={!permissions.canCreateAgents}
                value={type}
                onChange={(e) => setType(e.target.value as AgentType)}
                className={inputClassName}
              >
                <option value="ai">AI Agent Spec</option>
                <option value="human">Human Member</option>
              </select>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="agt-role">Role Title</FieldLabel>
            <input
              id="agt-role"
              required
              disabled={!permissions.canCreateAgents}
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="agt-div">Division</FieldLabel>
              <select
                id="agt-div"
                disabled={!permissions.canCreateAgents}
                value={division}
                onChange={(e) => setDivision(e.target.value as DivisionId | 'shared')}
                className={inputClassName}
              >
                <option value="shared">Shared / Both</option>
                <option value="adziink">Adziink</option>
                <option value="tamkin_express">Tamkin Express</option>
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="agt-dept">Department</FieldLabel>
              <select
                id="agt-dept"
                disabled={!permissions.canCreateAgents}
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value as DepartmentId)}
                className={inputClassName}
              >
                {state.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="agt-desc">Role Description</FieldLabel>
            <textarea
              id="agt-desc"
              rows={3}
              disabled={!permissions.canCreateAgents}
              value={roleDescription}
              onChange={(e) => setRoleDescription(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FieldLabel htmlFor="agt-caps">Planned Capabilities (comma separated)</FieldLabel>
            <input
              id="agt-caps"
              disabled={!permissions.canCreateAgents}
              value={capabilitiesText}
              onChange={(e) => setCapabilitiesText(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="agt-kpi-l">KPI Label</FieldLabel>
              <input
                id="agt-kpi-l"
                disabled={!permissions.canCreateAgents}
                value={demoKpiLabel}
                onChange={(e) => setDemoKpiLabel(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel htmlFor="agt-kpi-v">KPI Value (Demo / Target)</FieldLabel>
              <input
                id="agt-kpi-v"
                disabled={!permissions.canCreateAgents}
                value={demoKpiValue}
                onChange={(e) => setDemoKpiValue(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
