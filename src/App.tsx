import React, { useState } from 'react';
import { X } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { TaskFormDrawer } from './components/tasks/TaskFormDrawer';
import { ApprovalsAuditView } from './components/views/ApprovalsAuditView';
import { AutomationView } from './components/views/AutomationView';
import { CommandCenterView } from './components/views/CommandCenterView';
import { DepartmentsView } from './components/views/DepartmentsView';
import { GoalsView } from './components/views/GoalsView';
import { IntelligenceView } from './components/views/IntelligenceView';
import { KnowledgeView } from './components/views/KnowledgeView';
import {
  ClientsProjectsView,
  FinanceView,
  SalesRevenueView,
} from './components/views/OperationsViews';
import { SettingsView } from './components/views/SettingsView';
import { TasksView } from './components/views/TasksView';
import { WorkforceView } from './components/views/WorkforceView';
import { useWorkspace, WorkspaceProvider } from './context/WorkspaceContext';

function ExecutiveShell() {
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

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <ExecutiveShell />
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
