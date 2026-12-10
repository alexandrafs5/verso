/** The first word of a display name: "Good morning, Ale". */
export function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? '';
}

/**
 * Where the year stands: the share of it already gone, and the days left. Null when `year` is not
 * the current year (a past or future goal has no pace).
 */
export function goalPace(now: Date, year: number): { elapsed: number; daysLeft: number } | null {
  if (now.getFullYear() !== year) return null;
  const start = new Date(year, 0, 1).getTime();
  const end = new Date(year + 1, 0, 1).getTime();
  const day = 24 * 60 * 60 * 1000;
  const total = Math.round((end - start) / day);
  const passed = Math.floor((now.getTime() - start) / day) + 1;
  return { elapsed: passed / total, daysLeft: total - passed };
}
