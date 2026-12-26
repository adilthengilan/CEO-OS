import React, { useState } from 'react';
import {
  createAutomation,
  type AutomationActionType,
  type AutomationConditionField,
  type AutomationConditionOperator,
  type AutomationTriggerType,
} from '../../services/api/automationsApi';
import type { DivisionId, DivisionScope } from '../../types/domain';
import {
  Drawer,
  FieldLabel,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  inputClassName,
} from '../../components/ui/Primitives';

const TRIGGER_OPTIONS: { value: AutomationTriggerType; label: string }[] = [
  { value: 'manual', label: 'Manual trigger' },
  { value: 'task_status_changed', label: 'Task status changed' },
  { value: 'workflow_approved', label: 'Workflow approved' },
  { value: 'new_lead_created', label: 'New lead created' },
  { value: 'deal_stage_changed', label: 'Deal stage changed' },
  { value: 'scheduled', label: 'Scheduled trigger (metadata only)' },
  { value: 'kpi_threshold_reached', label: 'KPI threshold reached' },
];

const CONDITION_FIELDS: { value: AutomationConditionField; label: string }[] = [
  { value: 'division', label: 'Division' },
  { value: 'department', label: 'Department' },
  { value: 'user_role', label: 'User role' },
  { value: 'task_status', label: 'Task status' },
  { value: 'deal_value', label: 'Deal value (AED)' },
  { value: 'workflow_state', label: 'Workflow state' },
  { value: 'kpi_threshold', label: 'KPI threshold (%)' },
];

const CONDITION_OPERATORS: { value: AutomationConditionOperator; label: string }[] = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'not equals' },
  { value: 'gte', label: '>=' },
  { value: 'gt', label: '>' },
  { value: 'lte', label: '<=' },
  { value: 'lt', label: '<' },
];

const ACTION_OPTIONS: { value: AutomationActionType; label: string }[] = [
  { value: 'create_internal_task_proposal', label: 'Create internal task proposal' },
  { value: 'generate_ai_analysis', label: 'Generate AI analysis proposal' },
  { value: 'prepare_email_draft', label: 'Prepare email draft (Gmail)' },
  { value: 'prepare_whatsapp_draft', label: 'Prepare WhatsApp draft' },
  { value: 'prepare_calendar_event_draft', label: 'Prepare calendar event draft' },
  { value: 'prepare_invoice_draft', label: 'Prepare invoice draft (AED)' },
  { value: 'prepare_webhook_execution_request', label: 'Prepare webhook execution request' },
];

export function AutomationCreateDrawer({
  open,
  defaultDivisionScope,
  defaultOwnerName,
  onClose,
  onCreated,
}: {
  open: boolean;
  defaultDivisionScope: DivisionScope;
  defaultOwnerName: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [divisionScope, setDivisionScope] = useState<DivisionScope>(defaultDivisionScope);
  const [department, setDepartment] = useState('sales');
  const [ownerName, setOwnerName] = useState(defaultOwnerName || 'Tariq Al-Mansoori');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('new_lead_created');
  const [scheduleExpression, setScheduleExpression] = useState('0 9 * * 1');
  const [condField, setCondField] = useState<AutomationConditionField>('division');
  const [condOp, setCondOp] = useState<AutomationConditionOperator>('equals');
  const [condValue, setCondValue] = useState('adziink');
  const [actionType, setActionType] = useState<AutomationActionType>('prepare_email_draft');
  const [actionTitle, setActionTitle] = useState('Prepare client follow-up draft');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const parsedVal =
        condField === 'deal_value' || condField === 'kpi_threshold'
          ? Number(condValue) || 0
          : condValue.trim();

      const responsibleDivision: DivisionId | 'shared' =
        divisionScope === 'all' ? 'shared' : divisionScope;

      await createAutomation({
        name: name.trim(),
        description: description.trim(),
        divisionScope,
        responsibleDivision,
        department,
        ownerName: ownerName.trim(),
        trigger: {
          type: triggerType,
          description:
            TRIGGER_OPTIONS.find((t) => t.value === triggerType)?.label ?? triggerType,
          ...(triggerType === 'scheduled' ? { scheduleExpression } : {}),
        },
        conditions: [
          {
            field: condField,
            operator: condOp,
            value: parsedVal,
          },
        ],
        actions: [
          {
            type: actionType,
            title: actionTitle.trim() || actionType.replace(/_/g, ' '),
            payloadTemplate: {
              division: responsibleDivision,
              summary: name.trim().slice(0, 80),
            },
          },
        ],
      });

      setName('');
      setDescription('');
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create automation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      open={open}
      title="Create Automation Draft"
      subtitle="DRAFT · APPROVAL_REQUIRED · DRY_RUN only — no live external actions execute."
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className={buttonSecondaryClassName}>
            Cancel
          </button>
          <button
            type="submit"
            form="create-automation-form"
            disabled={submitting || name.trim().length < 3 || description.trim().length < 5}
            className={buttonPrimaryClassName}
          >
            {submitting ? 'Saving…' : 'Save Draft'}
          </button>
        </div>
      }
    >
      <form id="create-automation-form" onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div>
          <FieldLabel htmlFor="auto-name">Automation Name</FieldLabel>
          <input
            id="auto-name"
            className={inputClassName}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Follow up qualified Tamkin Express leads"
            required
          />
        </div>

        <div>
          <FieldLabel htmlFor="auto-desc">Description</FieldLabel>
          <textarea
            id="auto-desc"
            rows={2}
            className={inputClassName}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the trigger, intended draft action, and approval boundary."
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="auto-div">Responsible Division</FieldLabel>
            <select
              id="auto-div"
              className={inputClassName}
              value={divisionScope}
              onChange={(e) => setDivisionScope(e.target.value as DivisionScope)}
            >
              <option value="adziink">Adziink</option>
              <option value="tamkin_express">Tamkin Express</option>
              <option value="all">Shared (All Divisions)</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="auto-dept">Department</FieldLabel>
            <select
              id="auto-dept"
              className={inputClassName}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="sales">Sales</option>
              <option value="marketing">Marketing</option>
              <option value="operations">Operations</option>
              <option value="finance">Finance</option>
              <option value="technology">Technology</option>
            </select>
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="auto-owner">Accountable Owner</FieldLabel>
          <input
            id="auto-owner"
            className={inputClassName}
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            required
          />
        </div>

        <div className="border-t border-white/[0.07] pt-4 space-y-3">
          <div className="text-xs font-medium text-slate-300">Trigger Builder</div>
          <select
            aria-label="Trigger type"
            className={inputClassName}
            value={triggerType}
            onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
          >
            {TRIGGER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {triggerType === 'scheduled' && (
            <input
              aria-label="Cron schedule expression"
              className={`${inputClassName} font-mono`}
              value={scheduleExpression}
              onChange={(e) => setScheduleExpression(e.target.value)}
              placeholder="Cron expression (e.g. 0 9 * * 1)"
            />
          )}
        </div>

        <div className="border-t border-white/[0.07] pt-4 space-y-3">
          <div className="text-xs font-medium text-slate-300">Condition Builder</div>
          <div className="grid grid-cols-3 gap-2">
            <select
              aria-label="Condition field"
              className={inputClassName}
              value={condField}
              onChange={(e) => setCondField(e.target.value as AutomationConditionField)}
            >
              {CONDITION_FIELDS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Condition operator"
              className={inputClassName}
              value={condOp}
              onChange={(e) => setCondOp(e.target.value as AutomationConditionOperator)}
            >
              {CONDITION_OPERATORS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <input
              aria-label="Condition value"
              className={inputClassName}
              value={condValue}
              onChange={(e) => setCondValue(e.target.value)}
              placeholder="Value"
            />
          </div>
        </div>

        <div className="border-t border-white/[0.07] pt-4 space-y-3">
          <div className="text-xs font-medium text-slate-300">Action Builder (SIMULATED / DRY_RUN)</div>
          <select
            aria-label="Action type"
            className={inputClassName}
            value={actionType}
            onChange={(e) => setActionType(e.target.value as AutomationActionType)}
          >
            {ACTION_OPTIONS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
          <input
            aria-label="Action title"
            className={inputClassName}
            value={actionTitle}
            onChange={(e) => setActionTitle(e.target.value)}
            placeholder="Action proposal title"
          />
          <p className="text-[11px] text-slate-500">
            All external actions generate sanitized proposals requiring human approval before simulation.
          </p>
        </div>
      </form>
    </Drawer>
  );
}
