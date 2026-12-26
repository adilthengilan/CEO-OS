import React from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  CheckSquare,
  Compass,
  FolderKanban,
  Lock,
  ScrollText,
  ShieldCheck,
  Target,
  TrendingUp,
  Wallet,
  Workflow,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { ROLE_PERMISSIONS } from '../../config/permissions';
import type { DivisionScope, NavSectionId } from '../../types/domain';
import { useWorkspace } from '../../hooks/useWorkspace';
import { matchesDivisionScope } from '../../utils/formatters';

interface NavGroup {
  heading: string;
  items: {
    id: NavSectionId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Command',
    items: [
      { id: 'command-center', label: 'CEO Command Center', icon: Activity },
      { id: 'intelligence', label: 'CEO Intelligence', icon: Compass },
    ],
  },
  {
    heading: 'Organization',
    items: [
      { id: 'workforce', label: 'AI Workforce', icon: Bot },
      { id: 'departments', label: 'Departments', icon: Building2 },
      { id: 'tasks', label: 'Tasks & Execution', icon: CheckSquare },
      { id: 'goals', label: 'Goals & Strategy', icon: Target },
    ],
  },
  {
    heading: 'Business',
    items: [
      { id: 'sales', label: 'Sales & Revenue', icon: TrendingUp },
      { id: 'clients', label: 'Clients & Projects', icon: FolderKanban },
      { id: 'finance', label: 'Finance', icon: Wallet },
    ],
  },
  {
    heading: 'Systems & Governance',
    items: [
      { id: 'knowledge', label: 'Company Knowledge', icon: BookOpen },
      { id: 'automation', label: 'Automation Center', icon: Workflow },
      { id: 'approvals', label: 'Approvals & Audit', icon: ShieldCheck },
      { id: 'audit', label: 'Audit & Governance', icon: ScrollText },
    ],
  },
];

export function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const {
    state,
    activeSection,
    setActiveSection,
    divisionScope,
    setDivisionScope,
    allowedDivisions,
  } = useWorkspace();
  const { verifiedIdentity } = useAuth();

  const pendingApprovals = state.approvals.filter(
    (a) => a.status === 'pending' && matchesDivisionScope(a.division, divisionScope),
  ).length;
  const openTasks = state.tasks.filter(
    (t) => t.status !== 'done' && matchesDivisionScope(t.division, divisionScope),
  ).length;

  const handleSelect = (id: NavSectionId) => {
    setActiveSection(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#0E121A] border-r border-white/[0.075]">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.07] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('command-center')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <div className="w-7 h-7 rounded-md bg-[#1456FF]/20 border border-[#1456FF]/50 flex items-center justify-center shrink-0">
            <Briefcase className="w-3.5 h-3.5 text-[#5B8CFF]" />
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            CEO OS
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Logical Division Switcher */}
      <div className="px-3 pt-3.5 pb-2 border-b border-white/[0.06] shrink-0">
        <div className="px-1 mb-1.5 text-[11px] font-medium text-slate-500">Division Scope</div>
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-[#0B0E14] border border-white/[0.07]">
          {([
            ['all', 'All'],
            ['adziink', 'Adziink'],
            ['tamkin_express', 'Tamkin'],
          ] as [DivisionScope, string][]).map(([key, label]) => {
            const active = divisionScope === key;
            const permitted =
              key === 'all'
                ? allowedDivisions.includes('adziink') &&
                  allowedDivisions.includes('tamkin_express')
                : allowedDivisions.includes(key);
            return (
              <button
                key={key}
                type="button"
                disabled={!permitted}
                onClick={() => setDivisionScope(key)}
                className={`px-1.5 py-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  !permitted
                    ? 'text-slate-600 opacity-45 cursor-not-allowed'
                    : active
                      ? 'bg-[#1456FF] text-white cursor-pointer'
                      : 'text-slate-400 hover:text-slate-200 cursor-pointer'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 12 Primary Modules */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto executive-scroll px-3 py-4 space-y-5"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-500">
              {group.heading}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                const count =
                  item.id === 'approvals' && pendingApprovals > 0
                    ? pendingApprovals
                    : item.id === 'tasks'
                      ? openTasks
                      : null;

                const isRestrictedAudit =
                  item.id === 'audit' &&
                  Boolean(verifiedIdentity) &&
                  !ROLE_PERMISSIONS[verifiedIdentity!.role]?.canViewAudit;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-[13px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1456FF]/[0.16] text-white font-medium'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#5B8CFF]' : 'text-slate-500'
                        }`}
                      />
                      <span className="truncate whitespace-nowrap">{item.label}</span>
                    </span>
                    {isRestrictedAudit ? (
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-label="Restricted to Owner and CEO" />
                    ) : count !== null ? (
                      <span
                        className={`font-mono tabular-nums text-[11px] shrink-0 ${
                          item.id === 'approvals' && pendingApprovals > 0
                            ? 'text-amber-400'
                            : active
                              ? 'text-slate-200'
                              : 'text-slate-500'
                        }`}
                      >
                        {count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Executive Profile & Settings Access */}
      <div className="px-4 py-3.5 border-t border-white/[0.07] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('settings')}
          className="w-full flex items-center gap-3 text-left rounded-md p-1.5 -m-1.5 hover:bg-white/[0.04] transition-colors cursor-pointer"
        >
          <img
            src="/src/assets/images/ceo_executive_avatar_1798229236090.jpg"
            alt="Tariq Al-Mansoori"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-md object-cover border border-white/[0.1] shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-slate-100 truncate">
              {verifiedIdentity?.displayName ?? state.profile.displayName}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {verifiedIdentity
                ? `${ROLE_PERMISSIONS[verifiedIdentity.role]?.label ?? verifiedIdentity.role} · Settings`
                : `Settings · FY${state.profile.fiscalYear}`}
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={onCloseMobile} aria-hidden="true" />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
