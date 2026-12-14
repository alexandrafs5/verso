import { Inject, Injectable, Logger } from '@nestjs/common';
import { TICK_TASKS, type TickTask } from './tick-task.js';

export interface TickResult {
  ranAt: string;
  tasks: { name: string; outcome: 'ok' | 'failed' }[];
}

@Injectable()
export class CronService {
  private readonly logger = new Logger(CronService.name);

  constructor(@Inject(TICK_TASKS) private readonly tasks: readonly TickTask[]) {}

  /** Runs every task. One failing task never stops the others or fails the tick. */
  async runTick(now: Date = new Date()): Promise<TickResult> {
    const results: TickResult['tasks'] = [];
    for (const task of this.tasks) {
      try {
        await task.run(now);
        results.push({ name: task.name, outcome: 'ok' });
      } catch (error) {
        this.logger.error(
          `Tick task "${task.name}" failed: ${error instanceof Error ? error.message : String(error)}`,
        );
        results.push({ name: task.name, outcome: 'failed' });
      }
    }
    return { ranAt: now.toISOString(), tasks: results };
  }
}
