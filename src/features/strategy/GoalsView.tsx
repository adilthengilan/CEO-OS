import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatFilsAsAed } from '../../../shared/domain/money';
import { useRevenueSummary } from '../../hooks/useCompanyData';
import { useWorkspace } from '../../hooks/useWorkspace';
import type {
  DepartmentId,
  DivisionId,
  GoalHorizon,
  GoalStatus,
  StrategicGoal,
} from '../../types/domain';
import {
  departmentLabel,
  divisionLabel,
  formatAed,
  formatPercent,
  goalStatusLabel,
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
  ProgressBar,
  SectionHeader,
  Surface,
} from '../../components/ui/Primitives';

export function GoalsView() {
  const { state, divisionScope, permissions, createGoal, updateGoal, deleteGoal } = useWorkspace();
  const revenueSummary = useRevenueSummary(divisionScope);
  const [horizonFilter, setHorizonFilter] = useState<'all' | GoalHorizon>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<StrategicGoal | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [division, setDivision] = useState<DivisionId | 'shared'>('shared');
  const [horizon, setHorizon] = useState<GoalHorizon>('quarterly');
  const [departmentId, setDepartmentId] = useState<DepartmentId | 'company'>('company');
  const [targetValue, setTargetValue] = useState('100000');
  const [currentValue, setCurrentValue] = useState('0');
  const [dueDate, setDueDate] = useState('2026-12-31');
  const [ownerName, setOwnerName] = useState('');
  const [status, setStatus] = useState<GoalStatus>('on_track');

  const openCreate = () => {
    setEditingGoal(null);
    setTitle('');
    setDescription('');
    setDivision(divisionScope === 'all' ? 'shared' : divisionScope);
    setHorizon('quarterly');
    setDepartmentId('company');
    setTargetValue('100000');
    setCurrentValue('0');
    setDueDate('2026-12-31');
    setOwnerName(state.profile.displayName);
    setStatus('on_track');
    setDrawerOpen(true);
  };

  const openEdit = (goal: StrategicGoal) => {
    setEditingGoal(goal);
    setTitle(goal.title);
    setDescription(goal.description);
    setDivision(goal.division);
    setHorizon(goal.horizon);
    setDepartmentId(goal.departmentId);
    setTargetValue(String(goal.targetValue));
    setCurrentValue(String(goal.currentValue));
    setDueDate(goal.dueDate);
    setOwnerName(goal.ownerName);
    setStatus(goal.status);
    setDrawerOpen(true);
  };

  const filtered = useMemo(
    () =>
      state.goals.filter(
        (g) =>
          matchesDivisionScope(g.division, divisionScope) &&
          (horizonFilter === 'all' || g.horizon === horizonFilter),
      ),
    [state.goals, divisionScope, horizonFilter],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      description: description.trim(),
      division,
      horizon,
      departmentId,
      targetValue: Math.max(1, Number(targetValue) || 1),
      currentValue: Math.max(0, Number(currentValue) || 0),
      unit: 'AED' as const,
      dueDate,
      ownerName: ownerName.trim() || state.profile.displayName,
      status,
    };
    if (editingGoal) {
      updateGoal(editingGoal.id, payload);
    } else {
      createGoal(payload);
    }
    setDrawerOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Goals & Strategy"
        subtitle="Annual AED 1,000,000 target (AED 83,333/month), division goals for Adziink and Tamkin Express, and strategic initiatives (DEMO DATA)."
        actions={
          <button
            type="button"
            onClick={openCreate}
            disabled={!permissions.canEditGoals}
            className={buttonPrimaryClassName}
          >
            <Plus className="w-4 h-4" />
            <span>New Goal</span>
          </button>
        }
      />

      {revenueSummary.data && (
        <Surface className="p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <span className="text-xs font-medium text-slate-300">
              Division Revenue Planning Targets (Illustrative — Not Actual Revenue)
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              Total Plan: {formatFilsAsAed(revenueSummary.data.annualTargetFils)}/yr ·{' '}
              {formatFilsAsAed(revenueSummary.data.monthlyTargetFils)}/mo
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {revenueSummary.data.streamTargets.map((stream) => (
              <div
                key={stream.stream}
                className="rounded-md border border-white/[0.06] bg-white/[0.015] px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200">{stream.label}</div>
                  <div className="text-[11px] text-slate-500">
                    {divisionLabel(stream.primaryDivisionId)}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-xs font-semibold tabular-nums text-slate-100">
                    {formatFilsAsAed(stream.annualPlanningTargetFils)}
                  </div>
                  <div className="text-[10px] text-slate-500">Planning target</div>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      )}

      <div className="flex items-center gap-1 p-1 rounded-md bg-[#131822] border border-white/[0.07] self-start overflow-x-auto max-w-full">
        {([
          ['all', 'All Horizons'],
          ['annual', 'Annual'],
          ['quarterly', 'Quarterly'],
          ['monthly', 'Monthly'],
          ['department', 'Division / Dept'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setHorizonFilter(key)}
            className={`px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
              horizonFilter === key ? 'bg-[#181F2C] text-white' : 'text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No goals found"
          description="Create a strategic goal for this horizon or switch division scope."
        />
      ) : (
        <Surface className="divide-y divide-white/[0.06]">
          {filtered.map((goal) => {
            const tone =
              goal.status === 'on_track' || goal.status === 'completed'
                ? 'good'
                : goal.status === 'at_risk'
                  ? 'warn'
                  : 'bad';
            return (
              <div
                key={goal.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                    <span className="capitalize">{goal.horizon}</span>
                    <span aria-hidden="true">·</span>
                    <span>{divisionLabel(goal.division)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{departmentLabel(goal.departmentId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${semanticTextClass(tone)}`}>
                      {goalStatusLabel(goal.status)}
                    </span>
                  </div>
                  <h3 className="text-[15px] font-semibold text-slate-100">{goal.title}</h3>
                  <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
                    {goal.description}
                  </p>
                </div>

                <div className="w-full lg:w-80 shrink-0 space-y-2">
                  <div className="flex justify-between text-xs font-mono tabular-nums">
                    <span className="text-slate-200 font-medium">
                      {formatAed(goal.currentValue)} / {formatAed(goal.targetValue)}
                    </span>
                    <span className="text-slate-400">
                      {formatPercent(goal.currentValue, goal.targetValue)}
                    </span>
                  </div>
                  <ProgressBar
                    value={goal.currentValue}
                    max={goal.targetValue}
                    tone={tone === 'good' ? 'good' : tone === 'warn' ? 'warn' : 'bad'}
                  />
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Due {goal.dueDate}</span>
                    <button
                      type="button"
                      onClick={() => openEdit(goal)}
                      className="text-[#5B8CFF] hover:text-blue-300 font-medium cursor-pointer"
                    >
                      {permissions.canEditGoals ? 'Update Progress' : 'View'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </Surface>
      )}

      <Drawer
        open={drawerOpen}
        title={editingGoal ? `Edit · ${editingGoal.id}` : 'Create Goal'}
        onClose={() => setDrawerOpen(false)}
        footer={
          <div className="flex items-center justify-between gap-2">
            <div>
              {editingGoal && permissions.canEditGoals && editingGoal.id !== 'GOL-ANNUAL' && (
                <button
                  type="button"
                  onClick={() => {
                    deleteGoal(editingGoal.id);
                    setDrawerOpen(false);
                  }}
                  className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  Delete Goal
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
              {permissions.canEditGoals && (
                <button type="submit" form="goal-form" className={buttonPrimaryClassName}>
                  Save
                </button>
              )}
            </div>
          </div>
        }
      >
        <form id="goal-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <FieldLabel htmlFor="gt">Title</FieldLabel>
            <input
              id="gt"
              required
              disabled={!permissions.canEditGoals}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FieldLabel htmlFor="gd">Description</FieldLabel>
            <textarea
              id="gd"
              rows={3}
              disabled={!permissions.canEditGoals}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="gdiv">Division</FieldLabel>
              <select
                id="gdiv"
                disabled={!permissions.canEditGoals}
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
              <FieldLabel htmlFor="gh">Horizon</FieldLabel>
              <select
                id="gh"
                disabled={!permissions.canEditGoals}
                value={horizon}
                onChange={(e) => setHorizon(e.target.value as GoalHorizon)}
                className={inputClassName}
              >
                <option value="annual">Annual</option>
                <option value="quarterly">Quarterly</option>
                <option value="monthly">Monthly</option>
                <option value="department">Department / Division</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="gc">Current (AED)</FieldLabel>
              <input
                id="gc"
                type="number"
                min={0}
                disabled={!permissions.canEditGoals}
                value={currentValue}
                onChange={(e) => setCurrentValue(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <FieldLabel htmlFor="gtar">Target (AED)</FieldLabel>
              <input
                id="gtar"
                type="number"
                min={1}
                disabled={!permissions.canEditGoals}
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="gs">Status</FieldLabel>
              <select
                id="gs"
                disabled={!permissions.canEditGoals}
                value={status}
                onChange={(e) => setStatus(e.target.value as GoalStatus)}
                className={inputClassName}
              >
                <option value="on_track">On Track</option>
                <option value="at_risk">At Risk</option>
                <option value="behind">Behind</option>
                <option value="completed">Achieved</option>
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="gd2">Due Date</FieldLabel>
              <input
                id="gd2"
                type="date"
                disabled={!permissions.canEditGoals}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
