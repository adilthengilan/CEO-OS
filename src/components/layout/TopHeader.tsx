import React from 'react';
import { Menu, Plus } from 'lucide-react';
import type { NavSectionId, UserRole } from '../../types/domain';
import { useWorkspace } from '../../context/WorkspaceContext';
import { ROLE_PERMISSIONS } from '../../services/repository';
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
  const { state, activeSection, divisionScope, permissions, switchRole } = useWorkspace();
  const breadcrumb = findSectionLabel(activeSection);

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

      <div className="flex items-center gap-4 shrink-0">
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
          <label htmlFor="header-role-select" className="sr-only">
            Preview role
          </label>
          <span className="text-slate-500 whitespace-nowrap">Role</span>
          <select
            id="header-role-select"
            value={state.profile.currentRole}
            onChange={(e) => switchRole(e.target.value as UserRole)}
            className="bg-[#131822] border border-white/[0.09] rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-[#1456FF] cursor-pointer"
          >
            {(Object.keys(ROLE_PERMISSIONS) as UserRole[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_PERMISSIONS[role].label}
              </option>
            ))}
          </select>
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
      </div>
    </header>
  );
}
