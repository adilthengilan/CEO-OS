import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Sidebar } from '../components/layout/Sidebar';
import { TopHeader } from '../components/layout/TopHeader';
import { ApprovalsAuditView } from '../features/approvals/ApprovalsAuditView';
import { AuditGovernanceView } from '../features/audit/AuditGovernanceView';
import { AutomationView } from '../features/automation/AutomationView';
import { ClientsProjectsView } from '../features/clients/ClientsProjectsView';
import { CommandCenterView } from '../features/command-center/CommandCenterView';
import { DepartmentsView } from '../features/departments/DepartmentsView';
import { FinanceView } from '../features/finance/FinanceView';
import { IntelligenceView } from '../features/intelligence/IntelligenceView';
import { KnowledgeView } from '../features/knowledge/KnowledgeView';
import { SalesRevenueView } from '../features/sales/SalesRevenueView';
import { SettingsView } from '../features/settings/SettingsView';
import { GoalsView } from '../features/strategy/GoalsView';
import { TaskFormDrawer } from '../features/tasks/TaskFormDrawer';
import { TasksView } from '../features/tasks/TasksView';
import { WorkforceView } from '../features/workforce/WorkforceView';
import { useWorkspace } from '../hooks/useWorkspace';

export function ExecutiveShell() {
  const { activeSection, toastMessage, dismissToast } = useWorkspace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);

  const renderView = () => {
    switch (activeSection) {
      case 'command-center':
        return <CommandCenterView />;
      case 'intelligence':
        return <IntelligenceView />;
      case 'workforce':
        return <WorkforceView />;
      case 'departments':
        return <DepartmentsView />;
      case 'tasks':
        return <TasksView />;
      case 'goals':
        return <GoalsView />;
      case 'sales':
        return <SalesRevenueView />;
      case 'clients':
        return <ClientsProjectsView />;
      case 'finance':
        return <FinanceView />;
      case 'knowledge':
        return <KnowledgeView />;
      case 'automation':
        return <AutomationView />;
      case 'approvals':
        return <ApprovalsAuditView />;
      case 'audit':
        return <AuditGovernanceView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <CommandCenterView />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#0B0E14] text-[#F1F5F9]">
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onQuickCreateTask={() => setQuickTaskOpen(true)}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {renderView()}
        </main>
      </div>

      <TaskFormDrawer open={quickTaskOpen} onClose={() => setQuickTaskOpen(false)} />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-md border border-white/[0.12] bg-[#131822] px-4 py-2.5 text-xs text-slate-100 shadow-lg"
        >
          <span
            className={
              toastMessage.tone === 'success'
                ? 'text-emerald-400'
                : toastMessage.tone === 'warn'
                  ? 'text-amber-400'
                  : 'text-[#5B8CFF]'
            }
          >
            {toastMessage.text}
          </span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
