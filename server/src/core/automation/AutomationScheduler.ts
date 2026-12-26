import type { AutomationDefinition } from './types';

export interface ScheduledAutomationRegistration {
  readonly automationId: string;
  readonly organizationId: string;
  readonly scheduleExpression: string;
  readonly registeredAt: string;
  readonly mode: 'METADATA_ONLY_NO_AUTO_EXECUTION';
}

/**
 * Interface for future backend cron/job schedulers.
 * In Phase 8.5, scheduling metadata is registered only — nothing executes autonomously.
 */
export interface AutomationScheduler {
  register(definition: AutomationDefinition): ScheduledAutomationRegistration | null;
  unregister(automationId: string): void;
  listRegistered(organizationId: string): readonly ScheduledAutomationRegistration[];
}

export class InMemoryAutomationScheduler implements AutomationScheduler {
  private readonly schedules = new Map<string, ScheduledAutomationRegistration>();

  register(definition: AutomationDefinition): ScheduledAutomationRegistration | null {
    if (definition.trigger.type !== 'scheduled' || !definition.trigger.scheduleExpression) {
      this.schedules.delete(definition.automationId);
      return null;
    }
    const entry: ScheduledAutomationRegistration = {
      automationId: definition.automationId,
      organizationId: definition.organizationId,
      scheduleExpression: definition.trigger.scheduleExpression,
      registeredAt: new Date().toISOString(),
      mode: 'METADATA_ONLY_NO_AUTO_EXECUTION',
    };
    this.schedules.set(definition.automationId, entry);
    return entry;
  }

  unregister(automationId: string): void {
    this.schedules.delete(automationId);
  }

  listRegistered(organizationId: string): readonly ScheduledAutomationRegistration[] {
    return Array.from(this.schedules.values()).filter(
      (entry) => entry.organizationId === organizationId,
    );
  }
}
