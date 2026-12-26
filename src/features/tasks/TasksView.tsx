import React, { useMemo, useState } from 'react';
import { Check, LayoutGrid, List, Plus, Search } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import type {
  DepartmentId,
  ExecutionTask,
  TaskPriority,
  TaskStatus,
} from '../../types/domain';
import {
  departmentLabel,
  divisionLabel,
  matchesDivisionScope,
  priorityLabel,
  semanticTextClass,
  taskStatusLabel,
  verificationLabel,
} from '../../utils/formatters';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  EmptyState,
  inputClassName,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';
import { TaskFormDrawer } from './TaskFormDrawer';
import { WorkflowCenter } from './WorkflowCenter';

const BOARD_COLUMNS: TaskStatus[] = ['backlog', 'in_progress', 'blocked', 'review', 'done'];

export function TasksView() {
  const { state, divisionScope, permissions, updateTaskStatus, verifyTask } = useWorkspace();
  const [sectionTab, setSectionTab] = useState<'workflows' | 'operational'>('workflows');
  const [viewMode, setViewMode] = useState<'table' | 'board'>('table');
  const [deptFilter, setDeptFilter] = useState<'all' | DepartmentId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [search, setSearch] = useState('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ExecutionTask | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tasks.filter((t) => {
      if (!matchesDivisionScope(t.division, divisionScope)) return false;
      if (deptFilter !== 'all' && t.departmentId !== deptFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.assigneeName.toLowerCase().includes(q)
      );
    });
  }, [state.tasks, divisionScope, deptFilter, statusFilter, priorityFilter, search]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Tasks & Execution"
        subtitle={`Workflow planning center and operational task records scoped to ${divisionLabel(divisionScope)}. DEMO DATA — execution disabled.`}
        actions={
          sectionTab === 'operational' ? (
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setDrawerOpen(true);
              }}
              disabled={!permissions.canCreateTasks}
              className={buttonPrimaryClassName}
            >
              <Plus className="w-4 h-4" />
              <span>New Task</span>
            </button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07]">
          <button
            type="button"
            onClick={() => setSectionTab('workflows')}
            className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer ${
              sectionTab === 'workflows'
                ? 'bg-[#181F2C] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Workflow Center (Draft Plans)
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('operational')}
            className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer ${
              sectionTab === 'operational'
                ? 'bg-[#181F2C] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Operational Tasks (Demo)
          </button>
        </div>
      </div>

      {sectionTab === 'workflows' ? (
        <WorkflowCenter divisionScope={divisionScope} />
      ) : (
        <>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, title, owner..."
              className={`${inputClassName} pl-8 w-52`}
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as 'all' | DepartmentId)}
            className={`${inputClassName} w-40`}
          >
            <option value="all">All Departments</option>
            {state.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TaskStatus)}
            className={`${inputClassName} w-36`}
          >
            <option value="all">All Statuses</option>
            {BOARD_COLUMNS.map((s) => (
              <option key={s} value={s}>
                {taskStatusLabel(s)}
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            className={`${inputClassName} w-36`}
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07] self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
              viewMode === 'table' ? 'bg-[#181F2C] text-white' : 'text-slate-400'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Table</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('board')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
              viewMode === 'board' ? 'bg-[#181F2C] text-white' : 'text-slate-400'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Board</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching tasks"
          description="Clear filters or create a new task for this division."
          action={
            <button
              type="button"
              onClick={() => {
                setDeptFilter('all');
                setStatusFilter('all');
                setPriorityFilter('all');
                setSearch('');
              }}
              className={buttonSecondaryClassName}
            >
              Clear Filters
            </button>
          }
        />
      ) : viewMode === 'table' ? (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.07] text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Task</th>
                  <th className="py-3 px-3">Division</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Owner</th>
                  <th className="py-3 px-3">Priority</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Verification</th>
                  <th className="py-3 px-5 text-right">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {filtered.map((task) => {
                  const pTone =
                    task.priority === 'critical'
                      ? 'bad'
                      : task.priority === 'high'
                        ? 'warn'
                        : 'neutral';
                  const vTone =
                    task.verificationStatus === 'verified'
                      ? 'good'
                      : task.verificationStatus === 'awaiting_review'
                        ? 'accent'
                        : 'neutral';
                  return (
                    <tr key={task.id} className="hover:bg-white/[0.025]">
                      <td className="py-3.5 px-5 align-top max-w-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTask(task);
                            setDrawerOpen(true);
                          }}
                          className="text-left group cursor-pointer"
                        >
                          <div className="font-mono text-[11px] text-slate-500">{task.id}</div>
                          <div className="font-medium text-slate-100 group-hover:text-[#5B8CFF] mt-0.5">
                            {task.title}
                          </div>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 align-top text-slate-300 whitespace-nowrap">
                        {divisionLabel(task.division)}
                      </td>
                      <td className="py-3.5 px-3 align-top text-slate-300 whitespace-nowrap">
                        {departmentLabel(task.departmentId)}
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="text-slate-200">{task.assigneeName}</div>
                        <div className="text-[11px] text-slate-500">
                          {task.assigneeType === 'ai' ? 'AI Spec' : 'Human'}
                        </div>
                      </td>
                      <td
                        className={`py-3.5 px-3 align-top text-xs font-medium whitespace-nowrap ${semanticTextClass(pTone)}`}
                      >
                        {priorityLabel(task.priority)}
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <select
                          value={task.status}
                          disabled={!permissions.canCreateTasks}
                          onChange={(e) => updateTaskStatus(task.id, e.target.value as TaskStatus)}
                          className="bg-[#0B0E14] border border-white/[0.08] rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-[#1456FF] cursor-pointer"
                        >
                          {BOARD_COLUMNS.map((s) => (
                            <option key={s} value={s}>
                              {taskStatusLabel(s)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className={`text-xs font-medium ${semanticTextClass(vTone)}`}>
                            {verificationLabel(task.verificationStatus)}
                          </span>
                          {permissions.canVerifyTasks && task.verificationStatus !== 'verified' && (
                            <button
                              type="button"
                              onClick={() => verifyTask(task.id, 'verified')}
                              className="p-1 rounded text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                              title="Verify"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 align-top text-right font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                        {task.deadline}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
          {BOARD_COLUMNS.map((col) => {
            const colTasks = filtered.filter((t) => t.status === col);
            return (
              <div
                key={col}
                className="rounded-lg bg-[#0E121A] border border-white/[0.07] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between px-1 pb-1 border-b border-white/[0.06]">
                  <span className="text-xs font-semibold text-slate-200">
                    {taskStatusLabel(col)}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {colTasks.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {colTasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => {
                        setEditingTask(task);
                        setDrawerOpen(true);
                      }}
                      className="w-full text-left rounded-md bg-[#131822] border border-white/[0.07] hover:border-white/[0.15] p-3 space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-mono">{task.id}</span>
                        <span>{divisionLabel(task.division)}</span>
                      </div>
                      <div className="text-[13px] font-medium text-slate-100 leading-snug">
                        {task.title}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {departmentLabel(task.departmentId)} · {task.deadline}
                      </div>
                    </button>
                  ))}
                  {colTasks.length === 0 && (
                    <div className="py-6 text-center text-[11px] text-slate-600">Empty</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TaskFormDrawer
        open={drawerOpen}
        editingTask={editingTask}
        onClose={() => setDrawerOpen(false)}
      />
        </>
      )}
    </div>
  );
}
