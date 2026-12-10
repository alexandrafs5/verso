/**
 * Pages per day over the days of the month so far, today included (SPEC 29). Pure: no Nest or
 * Prisma imports.
 */
export function avgPagesPerDay(pagesRead: number, dayOfMonth: number): number {
  if (dayOfMonth < 1) return 0;
  return Math.round(pagesRead / dayOfMonth);
}
