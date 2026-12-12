import type { EventEmitter2 } from '@nestjs/event-emitter';

/** A Goodreads import reached `COMPLETED` (SPEC 55). */
export const IMPORT_FINISHED = 'import.finished';
export type ImportFinished = { userId: string; importJobId: string };

/**
 * Call it after the commit that set `COMPLETED`. A listener error is logged by the event bus and
 * never fails the job.
 */
export async function emitImportFinished(
  events: EventEmitter2,
  payload: ImportFinished,
): Promise<void> {
  await events.emitAsync(IMPORT_FINISHED, payload);
}
