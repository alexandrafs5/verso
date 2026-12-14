/**
 * Pages per day over the days with a session, as Stats counts it (ARCHITECTURE §6.2). Pure: no
 * Nest or Prisma imports.
 */
export function avgPagesPerDay(pagesRead: number, daysRead: number): number {
  if (daysRead < 1) return 0;
  return Math.round(pagesRead / daysRead);
}
