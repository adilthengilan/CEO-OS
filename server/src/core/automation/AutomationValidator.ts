import { ValidationError } from '../../utils/errors';
import type { IntegrationRegistry } from '../integrations/IntegrationRegistry';
import type {
  AutomationAction,
  AutomationActionType,
  AutomationCondition,
  AutomationConditionField,
  AutomationConditionOperator,
  AutomationTrigger,
  AutomationTriggerType,
  CreateAutomationInput,
  UpdateAutomationInput,
} from './types';

export const VALID_TRIGGER_TYPES: ReadonlySet<AutomationTriggerType> = new Set([
  'manual',
  'task_status_changed',
  'workflow_approved',
  'new_lead_created',
  'deal_stage_changed',
  'scheduled',
  'kpi_threshold_reached',
]);

export const VALID_CONDITION_FIELDS: ReadonlySet<AutomationConditionField> = new Set([
  'division',
  'department',
  'user_role',
  'task_status',
  'deal_value',
  'workflow_state',
  'kpi_threshold',
]);

export const VALID_CONDITION_OPERATORS: ReadonlySet<AutomationConditionOperator> = new Set([
  'equals',
  'not_equals',
  'in',
  'gt',
  'gte',
  'lt',
  'lte',
]);

export const VALID_ACTION_TYPES: ReadonlySet<AutomationActionType> = new Set([
  'create_internal_task_proposal',
  'generate_ai_analysis',
  'prepare_email_draft',
  'prepare_whatsapp_draft',
  'prepare_calendar_event_draft',
  'prepare_invoice_draft',
  'prepare_webhook_execution_request',
]);

const DEFAULT_PROVIDER_BY_ACTION: Record<
  AutomationActionType,
  { providerId: string; operation?: string }
> = {
  create_internal_task_proposal: { providerId: 'internal-tasks' },
  generate_ai_analysis: { providerId: 'internal-ai' },
  prepare_email_draft: { providerId: 'gmail', operation: 'send_email' },
  prepare_whatsapp_draft: { providerId: 'whatsapp-business', operation: 'send_whatsapp_message' },
  prepare_calendar_event_draft: {
    providerId: 'google-calendar',
    operation: 'create_calendar_event',
  },
  prepare_invoice_draft: {
    providerId: 'accounting-invoicing',
    operation: 'generate_invoice_draft',
  },
  prepare_webhook_execution_request: {
    providerId: 'webhooks',
    operation: 'trigger_approved_webhook',
  },
};

export function resolveDefaultTargetForAction(type: AutomationActionType) {
  return DEFAULT_PROVIDER_BY_ACTION[type];
}

/**
 * Validates automation definitions, triggers, conditions, actions, and rejects
 * any attempt to enable autonomous/live external execution.
 */
export class AutomationValidator {
  private readonly registry: IntegrationRegistry;

  constructor(registry: IntegrationRegistry) {
    this.registry = registry;
  }

  validateCreate(raw: unknown): CreateAutomationInput {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ValidationError('Automation payload must be an object.');
    }

    const obj = raw as Record<string, unknown>;
    if (obj.liveExecutionEnabled === true || obj.autonomousExecutionEnabled === true) {
      throw new ValidationError(
        'Live or autonomous external execution cannot be enabled in Phase 8.5.',
      );
    }

    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (name.length < 3 || name.length > 120) {
      throw new ValidationError('Automation name must be between 3 and 120 characters.', {
        field: 'name',
      });
    }

    const description = typeof obj.description === 'string' ? obj.description.trim() : '';
    if (description.length < 5 || description.length > 500) {
      throw new ValidationError('Automation description must be between 5 and 500 characters.', {
        field: 'description',
      });
    }

    const divisionScope = obj.divisionScope;
    if (divisionScope !== 'all' && divisionScope !== 'adziink' && divisionScope !== 'tamkin_express') {
      throw new ValidationError('divisionScope must be "all", "adziink", or "tamkin_express".', {
        field: 'divisionScope',
      });
    }

    const responsibleDivision = obj.responsibleDivision;
    if (
      responsibleDivision !== 'adziink' &&
      responsibleDivision !== 'tamkin_express' &&
      responsibleDivision !== 'shared'
    ) {
      throw new ValidationError(
        'responsibleDivision must be "adziink", "tamkin_express", or "shared".',
        { field: 'responsibleDivision' },
      );
    }

    const department = typeof obj.department === 'string' ? obj.department.trim() : 'operations';
    const ownerName = typeof obj.ownerName === 'string' ? obj.ownerName.trim() : '';
    if (!ownerName) {
      throw new ValidationError('ownerName is required for accountability.', {
        field: 'ownerName',
      });
    }

    const trigger = this.validateTrigger(obj.trigger);
    const conditions = this.validateConditions(obj.conditions ?? []);
    const actions = this.validateActions(obj.actions);

    return {
      name,
      description,
      divisionScope,
      responsibleDivision,
      department: department || 'operations',
      ownerName,
      trigger,
      conditions,
      actions,
      failurePolicy: {
        onFailure: 'halt_and_record',
        maxRetries: 0,
        notifyOwner: true,
      },
    };
  }

  validateUpdate(raw: unknown): UpdateAutomationInput {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ValidationError('Automation update payload must be an object.');
    }
    const obj = raw as Record<string, unknown>;
    if (obj.liveExecutionEnabled === true || obj.autonomousExecutionEnabled === true) {
      throw new ValidationError(
        'Live or autonomous external execution cannot be enabled in Phase 8.5.',
      );
    }

    const patch: Record<string, unknown> = {};
    if (obj.name !== undefined) {
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      if (name.length < 3 || name.length > 120) {
        throw new ValidationError('Automation name must be between 3 and 120 characters.', {
          field: 'name',
        });
      }
      patch.name = name;
    }
    if (obj.description !== undefined) {
      const description = typeof obj.description === 'string' ? obj.description.trim() : '';
      if (description.length < 5 || description.length > 500) {
        throw new ValidationError('Automation description must be between 5 and 500 characters.', {
          field: 'description',
        });
      }
      patch.description = description;
    }
    if (obj.department !== undefined && typeof obj.department === 'string') {
      patch.department = obj.department.trim() || 'operations';
    }
    if (obj.ownerName !== undefined && typeof obj.ownerName === 'string' && obj.ownerName.trim()) {
      patch.ownerName = obj.ownerName.trim();
    }
    if (obj.trigger !== undefined) {
      patch.trigger = this.validateTrigger(obj.trigger);
    }
    if (obj.conditions !== undefined) {
      patch.conditions = this.validateConditions(obj.conditions);
    }
    if (obj.actions !== undefined) {
      patch.actions = this.validateActions(obj.actions);
    }
    return patch as UpdateAutomationInput;
  }

  validateTrigger(raw: unknown): AutomationTrigger {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ValidationError('trigger must be an object.', { field: 'trigger' });
    }
    const t = raw as Record<string, unknown>;
    const type = t.type as AutomationTriggerType;
    if (!VALID_TRIGGER_TYPES.has(type)) {
      throw new ValidationError(`Unsupported trigger type "${String(t.type)}".`, {
        field: 'trigger.type',
      });
    }
    const description =
      typeof t.description === 'string' && t.description.trim()
        ? t.description.trim().slice(0, 240)
        : `Trigger on ${type}`;

    if (type === 'scheduled') {
      const schedule = typeof t.scheduleExpression === 'string' ? t.scheduleExpression.trim() : '';
      if (!schedule) {
        throw new ValidationError('Scheduled triggers require a scheduleExpression.', {
          field: 'trigger.scheduleExpression',
        });
      }
      return { type, description, scheduleExpression: schedule.slice(0, 80) };
    }

    return {
      type,
      description,
    };
  }

  validateConditions(raw: unknown): readonly AutomationCondition[] {
    if (!Array.isArray(raw)) {
      throw new ValidationError('conditions must be an array.', { field: 'conditions' });
    }
    if (raw.length > 12) {
      throw new ValidationError('A maximum of 12 conditions is allowed per automation.');
    }

    return raw.map((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new ValidationError(`Condition #${idx + 1} must be an object.`);
      }
      const c = item as Record<string, unknown>;
      const field = c.field as AutomationConditionField;
      const operator = c.operator as AutomationConditionOperator;
      if (!VALID_CONDITION_FIELDS.has(field)) {
        throw new ValidationError(`Unsupported condition field "${String(c.field)}".`);
      }
      if (!VALID_CONDITION_OPERATORS.has(operator)) {
        throw new ValidationError(`Unsupported condition operator "${String(c.operator)}".`);
      }
      const val = c.value;
      const validVal =
        typeof val === 'string' ||
        (typeof val === 'number' && Number.isFinite(val)) ||
        typeof val === 'boolean' ||
        (Array.isArray(val) && val.every((v) => typeof v === 'string'));
      if (!validVal) {
        throw new ValidationError(`Condition #${idx + 1} value must be string, number, boolean, or string[].`);
      }
      return {
        field,
        operator,
        value: Array.isArray(val) ? [...val] : (val as string | number | boolean),
      };
    });
  }

  validateActions(raw: unknown): readonly Omit<AutomationAction, 'requiresHumanApproval'>[] {
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new ValidationError('At least one action is required.', { field: 'actions' });
    }
    if (raw.length > 10) {
      throw new ValidationError('A maximum of 10 actions is allowed per automation.');
    }

    return raw.map((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new ValidationError(`Action #${idx + 1} must be an object.`);
      }
      const a = item as Record<string, unknown>;
      const type = a.type as AutomationActionType;
      if (!VALID_ACTION_TYPES.has(type)) {
        throw new ValidationError(`Unsupported action type "${String(a.type)}".`);
      }
      const defaults = DEFAULT_PROVIDER_BY_ACTION[type];
      const targetProviderId =
        typeof a.targetProviderId === 'string' && a.targetProviderId.trim()
          ? a.targetProviderId.trim()
          : defaults.providerId;

      const isInternal = targetProviderId === 'internal-tasks' || targetProviderId === 'internal-ai';
      if (!isInternal && !this.registry.has(targetProviderId)) {
        throw new ValidationError(
          `Action #${idx + 1} targets unknown integration provider "${targetProviderId}".`,
        );
      }

      const rawTemplate =
        a.payloadTemplate && typeof a.payloadTemplate === 'object' && !Array.isArray(a.payloadTemplate)
          ? (a.payloadTemplate as Record<string, unknown>)
          : {};
      const payloadTemplate: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(rawTemplate).slice(0, 16)) {
        if (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean') {
          payloadTemplate[k.slice(0, 64)] = typeof v === 'string' ? v.slice(0, 240) : v;
        }
      }

      return {
        actionId:
          typeof a.actionId === 'string' && a.actionId.trim()
            ? a.actionId.trim().slice(0, 64)
            : `act-${idx + 1}`,
        type,
        title:
          typeof a.title === 'string' && a.title.trim()
            ? a.title.trim().slice(0, 120)
            : type.replace(/_/g, ' '),
        targetProviderId,
        targetOperation: (a.targetOperation ?? defaults.operation) as AutomationAction['targetOperation'],
        payloadTemplate,
      };
    });
  }
}
