/** Something that may be due on each hourly tick. Enqueues work; must be idempotent per hour. */
export interface TickTask {
  readonly name: string;
  run(now: Date): Promise<void>;
}

/** The registry of tick tasks. M9.3 registered the cleanup; P6 adds the reminders. */
export const TICK_TASKS = Symbol('TICK_TASKS');
