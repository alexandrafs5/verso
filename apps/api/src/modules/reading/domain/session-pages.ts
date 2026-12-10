import { Progress } from './progress.js';

export type SessionPagesInput = {
  pagesRead: number | null;
  fromPercentBp: number;
  toPercentBp: number;
};

/**
 * The pages a session adds to a total (SPEC 36): the stored count, else the percent range on the
 * edition's page count, else nothing. Pure: no Nest or Prisma imports.
 */
export function sessionPages(session: SessionPagesInput, editionPageCount: number | null): number {
  if (session.pagesRead !== null) return session.pagesRead;
  if (editionPageCount === null) return 0;
  const from = Progress.fromPercent(session.fromPercentBp, editionPageCount);
  return Progress.fromPercent(session.toPercentBp, editionPageCount).pagesSince(from) ?? 0;
}
