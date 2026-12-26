import React, { useEffect, useState } from 'react';
import { useWorkspace } from '../../hooks/useWorkspace';
import type {
  DepartmentId,
  DivisionId,
  ExecutionTask,
  TaskPriority,
  TaskStatus,
  VerificationStatus,
} from '../../types/domain';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  Drawer,
  FieldLabel,
  inputClassName,
} from '../../components/ui/Primitives';

export function TaskFormDrawer({
  open,
  editingTask,
  defaultDepartmentId,
  onClose,
}: {
  open: boolean;
  editingTask?: ExecutionTask | null;
  defaultDepartmentId?: DepartmentId;
  onClose: () => void;
}) {
  const { state, divisionScope, permissions, createTask, updateTask, deleteTask } = useWorkspace();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [division, setDivision] = useState<DivisionId | 'shared'>('shared');
  const [departmentId, setDepartmentId] = useState<DepartmentId>('sales');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('high');
  const [status, setStatus] = useState<TaskStatus>('backlog');
  const [deadline, setDeadline] = useState('');
  const [expectedOutput, setExpectedOutput] = useState('');
  const [dependencies, setDependencies] = useState<string[]>([]);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('pending');

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description);
      setDivision(editingTask.division);
      setDepartmentId(editingTask.departmentId);
      setAssigneeId(editingTask.assigneeId);
      setPriority(editingTask.priority);
      setStatus(editingTask.status);
      setDeadline(editingTask.deadline);
      setExpectedOutput(editingTask.expectedOutput);
      setDependencies(editingTask.dependencies);
      setVerificationStatus(editingTask.verificationStatus);
    } else {
      const nextDept = defaultDepartmentId ?? 'sales';
      const defaultAgent = state.agents.find((a) => a.departmentId === nextDept) ?? state.agents[0];
      const twoWeeks = new Date();
      twoWeeks.setDate(twoWeeks.getDate() + 14);
      setTitle('');
      setDescription('');
      setDivision(divisionScope === 'all' ? 'shared' : divisionScope);
      setDepartmentId(nextDept);
      setAssigneeId(defaultAgent ? defaultAgent.id : '');
      setPriority('high');
      setStatus('backlog');
      setDeadline(twoWeeks.toISOString().slice(0, 10));
      setExpectedOutput('');
      setDependencies([]);
      setVerificationStatus('pending');
    }
  }, [open, editingTask, defaultDepartmentId, divisionScope, state.agents]);

  const toggleDependency = (taskId: string) => {
    setDependencies((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !expectedOutput.trim() || !deadline) return;
    const assignee = state.agents.find((a) => a.id === assigneeId);

    const payload = {
      title: title.trim(),
      description: description.trim(),
      division,
      departmentId,
      assigneeId: assignee ? assignee.id : 'unassigned',
      assigneeName: assignee ? assignee.name : 'Unassigned',
      assigneeType: assignee ? assignee.type : ('human' as const),
      priority,
      status,
      deadline,
      expectedOutput: expectedOutput.trim(),
      dependencies,
      verificationStatus,
    };

    if (editingTask) {
      updateTask(editingTask.id, payload);
    } else {
      createTask(payload);
    }
    onClose();
  };

  const otherTasks = state.tasks.filter((t) => !editingTask || t.id !== editingTask.id);

  return (
    <Drawer
      open={open}
      title={editingTask ? `Edit Task · ${editingTask.id}` : 'Create Execution Task'}
      subtitle="Assign division (Adziink / Tamkin Express / Shared), department, owner, due date, and expected output."
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-2">
          <div>
            {editingTask && permissions.canCreateTasks && (
              <button
                type="button"
                onClick={() => {
                  deleteTask(editingTask.id);
                  onClose();
                }}
                className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer px-2 py-1.5"
              >
                Delete Task
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={buttonSecondaryClassName}>
              Cancel
            </button>
            <button
              type="submit"
              form="task-editor-form"
              disabled={!permissions.canCreateTasks}
              className={buttonPrimaryClassName}
            >
              {editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </div>
      }
    >
      <form id="task-editor-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <FieldLabel htmlFor="tsk-title">Task Title</FieldLabel>
          <input
            id="tsk-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClassName}
          />
        </div>

        <div>
          <FieldLabel htmlFor="tsk-desc">Description</FieldLabel>
          <textarea
            id="tsk-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClassName}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="tsk-div">Division</FieldLabel>
            <select
              id="tsk-div"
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
            <FieldLabel htmlFor="tsk-dept">Department</FieldLabel>
            <select
              id="tsk-dept"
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
          <div>
            <FieldLabel htmlFor="tsk-assignee">Owner</FieldLabel>
            <select
              id="tsk-assignee"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className={inputClassName}
            >
              {state.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type === 'ai' ? 'AI Spec' : 'Human'})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="tsk-priority">Priority</FieldLabel>
            <select
              id="tsk-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className={inputClassName}
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="tsk-status">Status</FieldLabel>
            <select
              id="tsk-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className={inputClassName}
            >
              <option value="backlog">Backlog</option>
              <option value="in_progress">In Progress</option>
              <option value="blocked">Blocked</option>
              <option value="review">In Review</option>
              <option value="done">Completed</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="tsk-deadline">Due Date</FieldLabel>
            <input
              id="tsk-deadline"
              type="date"
              required
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className={inputClassName}
            />
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="tsk-output">Expected Output</FieldLabel>
          <textarea
            id="tsk-output"
            required
            rows={2}
            value={expectedOutput}
            onChange={(e) => setExpectedOutput(e.target.value)}
            className={inputClassName}
          />
        </div>

        <div>
          <FieldLabel htmlFor="tsk-verification">Verification Status</FieldLabel>
          <select
            id="tsk-verification"
            value={verificationStatus}
            disabled={!permissions.canVerifyTasks}
            onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)}
            className={inputClassName}
          >
            <option value="pending">Pending</option>
            <option value="awaiting_review">Awaiting Review</option>
            <option value="verified">Verified</option>
            <option value="rejected">Returned</option>
          </select>
        </div>

        <div>
          <FieldLabel>Dependencies ({dependencies.length} selected)</FieldLabel>
          <div className="max-h-32 overflow-y-auto executive-scroll rounded-md border border-white/[0.08] bg-[#0B0E14] divide-y divide-white/[0.05]">
            {otherTasks.map((t) => (
              <label
                key={t.id}
                className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.03] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={dependencies.includes(t.id)}
                  onChange={() => toggleDependency(t.id)}
                  className="accent-[#1456FF]"
                />
                <span className="font-mono text-slate-500 shrink-0">{t.id}</span>
                <span className="truncate">{t.title}</span>
              </label>
            ))}
          </div>
        </div>
      </form>
    </Drawer>
  );
}
