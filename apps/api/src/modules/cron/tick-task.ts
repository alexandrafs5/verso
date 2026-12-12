/** Something that may be due on each hourly tick. Enqueues work; must be idempotent per hour. */
export interface TickTask {
  readonly name: string;
  run(now: Date): Promise<void>;
}

/** The registry of tick tasks. Empty until M9.3 (cleanup) and P6 (reminders) register theirs. */
export const TICK_TASKS = Symbol('TICK_TASKS');
