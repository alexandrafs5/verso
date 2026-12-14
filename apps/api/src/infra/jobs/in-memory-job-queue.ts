import type { JobName, JobQueue } from './job-queue.js';

export interface EnqueuedJob {
  name: JobName;
  data: object;
  singletonKey?: string;
  startAfter?: Date;
  singletonSeconds?: number;
}

/** Test fake: records jobs and runs them on demand instead of polling Postgres. */
export class InMemoryJobQueue implements JobQueue {
  readonly pending: EnqueuedJob[] = [];
  /** Name and key of throttled jobs already accepted; the fake has no clock, so a slot never ends. */
  private readonly throttled = new Set<string>();
  private readonly handlers = new Map<JobName, (data: object) => Promise<void>>();

  async enqueue<T extends object>(
    name: JobName,
    data: T,
    opts?: { singletonKey?: string; startAfter?: Date; singletonSeconds?: number },
  ): Promise<void> {
    const singletonKey = opts?.singletonKey;
    if (opts?.singletonSeconds) {
      const slot = `${name}\u0000${singletonKey ?? ''}`;
      if (this.throttled.has(slot)) return;
      this.throttled.add(slot);
    }
    if (
      singletonKey !== undefined &&
      this.pending.some((job) => job.name === name && job.singletonKey === singletonKey)
    ) {
      return;
    }
    this.pending.push({
      name,
      data,
      singletonKey,
      startAfter: opts?.startAfter,
      singletonSeconds: opts?.singletonSeconds,
    });
  }

  work<T extends object>(name: JobName, handler: (data: T) => Promise<void>): void {
    this.handlers.set(name, handler as (data: object) => Promise<void>);
  }

  /** Runs and removes every pending job of `name`, in order. Throws if nobody works that name. */
  async runPending(name: JobName): Promise<number> {
    const handler = this.handlers.get(name);
    if (!handler) throw new Error(`No worker registered for job "${name}"`);
    const due = this.pending.filter((job) => job.name === name);
    for (const job of due) {
      this.pending.splice(this.pending.indexOf(job), 1);
      await handler(job.data);
    }
    return due.length;
  }
}
