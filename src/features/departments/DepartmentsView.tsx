import React, { useEffect, useState } from 'react';
import { ArrowRight, Edit3 } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { Department } from '../../types/domain';
import {
  agentStatusLabel,
  divisionLabel,
  formatAed,
  matchesDivisionScope,
  priorityLabel,
  semanticTextClass,
  taskStatusLabel,
} from '../../utils/formatters';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  Drawer,
  FieldLabel,
  inputClassName,
  ProgressBar,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

export function DepartmentsView() {
  const {
    state,
    divisionScope,
    permissions,
    selectedDepartmentId,
    setSelectedDepartmentId,
    setActiveSection,
    updateDepartment,
  } = useWorkspace();

  const activeDeptId = selectedDepartmentId ?? state.departments[0].id;
  const activeDept =
    state.departments.find((d) => d.id === activeDeptId) ?? state.departments[0];

  const [editOpen, setEditOpen] = useState(false);
  const [editLead, setEditLead] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editStatus, setEditStatus] = useState<Department['status']>('on_track');

  useEffect(() => {
    if (!editOpen) return;
    setEditLead(activeDept.leadName);
    setEditBudget(String(activeDept.monthlyBudgetAed));
    setEditNote(activeDept.healthNote);
    setEditStatus(activeDept.status);
  }, [editOpen, activeDept]);

  const deptAgents = state.agents.filter(
    (a) => a.departmentId === activeDept.id && matchesDivisionScope(a.division, divisionScope),
  );
  const deptTasks = state.tasks.filter(
    (t) => t.departmentId === activeDept.id && matchesDivisionScope(t.division, divisionScope),
  );

  const scopedSpend =
    divisionScope === 'adziink'
      ? activeDept.adziinkSpendDemoAed
      : divisionScope === 'tamkin_express'
        ? activeDept.tamkinSpendDemoAed
        : activeDept.adziinkSpendDemoAed + activeDept.tamkinSpendDemoAed;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateDepartment(activeDept.id, {
      leadName: editLead.trim() || activeDept.leadName,
      monthlyBudgetAed: Math.max(0, Number(editBudget) || 0),
      healthNote: editNote.trim(),
      status: editStatus,
    });
    setEditOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Departments"
        subtitle={`Sales, Marketing, Operations, Finance, and Technology · Scoped to ${divisionLabel(divisionScope)}.`}
        actions={
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            disabled={!permissions.canEditGoals}
            className={buttonSecondaryClassName}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit {activeDept.name}</span>
          </button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {state.departments.map((dept) => {
          const isSelected = dept.id === activeDept.id;
          const tone =
            dept.status === 'on_track' ? 'good' : dept.status === 'at_risk' ? 'warn' : 'bad';
          const openCount = state.tasks.filter(
            (t) =>
              t.departmentId === dept.id &&
              t.status !== 'done' &&
              matchesDivisionScope(t.division, divisionScope),
          ).length;
          return (
            <button
              key={dept.id}
              type="button"
              onClick={() => setSelectedDepartmentId(dept.id)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#181F2C] border-[#1456FF]/70'
                  : 'bg-[#131822] border-white/[0.07] hover:border-white/[0.14]'
              }`}
            >
              <div className="text-sm font-semibold text-slate-100">{dept.name}</div>
              <div className={`text-[11px] font-medium mt-1 ${semanticTextClass(tone)}`}>
                {dept.status === 'on_track'
                  ? 'On Track'
                  : dept.status === 'at_risk'
                    ? 'At Risk'
                    : 'Behind'}
              </div>
              <div className="mt-3 text-[11px] text-slate-400 font-mono tabular-nums">
                {openCount} open tasks
              </div>
            </button>
          );
        })}
      </div>

      <Surface className="p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pb-5 border-b border-white/[0.07]">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs text-slate-400">
              Lead: {activeDept.leadName} · {divisionLabel(divisionScope)} ·{' '}
              <span className="text-amber-400">DEMO DATA</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-100">{activeDept.name} Department</h2>
            <p className="text-sm text-slate-300 leading-relaxed">{activeDept.mandate}</p>
            <p className="text-xs text-slate-400">{activeDept.healthNote}</p>
          </div>
          <div className="w-full lg:w-72 space-y-2 shrink-0">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Demo Spend vs Monthly Budget</span>
              <span className="font-mono tabular-nums text-slate-200">
                {formatAed(scopedSpend)} / {formatAed(activeDept.monthlyBudgetAed)}
              </span>
            </div>
            <ProgressBar
              value={scopedSpend}
              max={activeDept.monthlyBudgetAed}
              tone={scopedSpend > activeDept.monthlyBudgetAed * 0.9 ? 'warn' : 'accent'}
            />
            {divisionScope === 'all' && (
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 pt-1">
                <span>Adziink: {formatAed(activeDept.adziinkSpendDemoAed)}</span>
                <span>Tamkin: {formatAed(activeDept.tamkinSpendDemoAed)}</span>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">
                Assigned Profiles ({deptAgents.length})
              </h3>
              <button
                type="button"
                onClick={() => setActiveSection('workforce')}
                className="text-xs text-[#5B8CFF] hover:text-blue-300 flex items-center gap-1 cursor-pointer"
              >
                <span>Directory</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
              {deptAgents.map((agent) => (
                <div key={agent.id} className="py-3 flex justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-slate-100 truncate">
                      {agent.name}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {divisionLabel(agent.division)} · {agent.roleTitle}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    {agentStatusLabel(agent.status)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">
                Department Tasks ({deptTasks.length})
              </h3>
              <button
                type="button"
                onClick={() => setActiveSection('tasks')}
                className="text-xs text-[#5B8CFF] hover:text-blue-300 flex items-center gap-1 cursor-pointer"
              >
                <span>All Tasks</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
              {deptTasks.map((task) => (
                <div key={task.id} className="py-3 flex justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-slate-100">{task.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {divisionLabel(task.division)} · {task.assigneeName} ·{' '}
                      {priorityLabel(task.priority)} · Due {task.deadline}
                    </div>
                  </div>
                  <span className="text-xs text-slate-300 whitespace-nowrap shrink-0">
                    {taskStatusLabel(task.status)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Surface>

      <Drawer
        open={editOpen}
        title={`Edit ${activeDept.name}`}
        onClose={() => setEditOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className={buttonSecondaryClassName}
            >
              Cancel
            </button>
            <button type="submit" form="dept-form" className={buttonPrimaryClassName}>
              Save
            </button>
          </div>
        }
      >
        <form id="dept-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel htmlFor="dl">Lead</FieldLabel>
            <input
              id="dl"
              value={editLead}
              onChange={(e) => setEditLead(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FieldLabel htmlFor="db">Monthly Budget (AED)</FieldLabel>
            <input
              id="db"
              type="number"
              min={0}
              value={editBudget}
              onChange={(e) => setEditBudget(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FieldLabel htmlFor="ds">Status</FieldLabel>
            <select
              id="ds"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as Department['status'])}
              className={inputClassName}
            >
              <option value="on_track">On Track</option>
              <option value="at_risk">At Risk</option>
              <option value="behind">Behind</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="dn">Note</FieldLabel>
            <textarea
              id="dn"
              rows={3}
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              className={inputClassName}
            />
          </div>
        </form>
      </Drawer>
    </div>
  );
}
