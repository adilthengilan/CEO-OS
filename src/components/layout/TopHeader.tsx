import React from 'react';
import { LogOut, Menu, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { NavSectionId } from '../../types/domain';
import { useAuth } from '../../app/AuthContext';
import { useWorkspace } from '../../hooks/useWorkspace';
import { ROLE_PERMISSIONS } from '../../config/permissions';
import { divisionLabel } from '../../utils/formatters';
import { NAV_GROUPS } from './Sidebar';

function findSectionLabel(id: NavSectionId): { group: string; label: string } {
  if (id === 'settings') return { group: 'Workspace', label: 'Settings' };
  for (const g of NAV_GROUPS) {
    const match = g.items.find((i) => i.id === id);
    if (match) return { group: g.heading, label: match.label };
  }
  return { group: 'Command', label: 'CEO Command Center' };
}

export function TopHeader({
  onOpenMobileMenu,
  onQuickCreateTask,
}: {
  onOpenMobileMenu: () => void;
  onQuickCreateTask: () => void;
}) {
  const { activeSection, divisionScope, permissions } = useWorkspace();
  const { verifiedIdentity, signOut, isBusy } = useAuth();
  const breadcrumb = findSectionLabel(activeSection);
  const roleLabel = verifiedIdentity
    ? ROLE_PERMISSIONS[verifiedIdentity.role]?.label ?? verifiedIdentity.role
    : 'Unverified';
  const isLocalDevAuth = verifiedIdentity?.authMode === 'LOCAL_DEVELOPMENT_AUTH';

  return (
    <header className="h-16 sticky top-0 z-30 bg-[#0B0E14]/95 backdrop-blur-sm border-b border-white/[0.075] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 whitespace-nowrap shrink-0">
            {divisionLabel(divisionScope)}
          </span>
          <span className="hidden sm:inline text-slate-700" aria-hidden="true">
            /
          </span>
          <span className="font-medium text-slate-100 truncate whitespace-nowrap">
            {breadcrumb.label}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div
          className={`hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[#131822] text-xs border ${
            isLocalDevAuth ? 'border-amber-500/35' : 'border-white/[0.08]'
          }`}
          title={
            isLocalDevAuth
              ? `LOCAL_DEVELOPMENT_AUTH · Organization: ${verifiedIdentity?.organizationId ?? '—'}`
              : `Verified Organization: ${verifiedIdentity?.organizationId ?? '—'}`
          }
        >
          {isLocalDevAuth ? (
            <>
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300 whitespace-nowrap">
                LOCAL_DEVELOPMENT_AUTH
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
            </>
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span className="text-slate-200 font-medium whitespace-nowrap">{roleLabel}</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
            {verifiedIdentity?.organizationId}
          </span>
        </div>

        <button
          type="button"
          onClick={onQuickCreateTask}
          disabled={!permissions.canCreateTasks}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#1456FF] hover:bg-[#1047DB] disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Task</span>
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void signOut()}
          title="Sign Out"
          aria-label="Sign Out"
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-white/[0.09] bg-[#131822] hover:bg-[#181F2C] text-xs text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </header>
  );
}
