// string for now; M9.3 narrows it to a union with the first real job name
export type JobName = string;

export interface JobQueue {
  enqueue<T extends object>(
    name: JobName,
    data: T,
    opts?: { singletonKey?: string; startAfter?: Date },
  ): Promise<void>;
  work<T extends object>(name: JobName, handler: (data: T) => Promise<void>): void;
}

export const JOB_QUEUE = Symbol('JOB_QUEUE');
