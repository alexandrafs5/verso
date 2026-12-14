// A plain string on purpose: a union would force a cast in every queue test (SPEC 49).
export type JobName = string;

export interface JobQueue {
  enqueue<T extends object>(
    name: JobName,
    data: T,
    opts?: { singletonKey?: string; startAfter?: Date; singletonSeconds?: number },
  ): Promise<void>;
  work<T extends object>(name: JobName, handler: (data: T) => Promise<void>): void;
}

export const JOB_QUEUE = Symbol('JOB_QUEUE');
