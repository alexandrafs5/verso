export const STATS_ROUTE = '/stats';

/** Longest range that is drawn day by day (SPEC 37). */
export const DAILY_MAX_DAYS = 62;
const MIN_YEAR = 1900;
const DAY_MS = 86_400_000;

export const PERIOD_KINDS = ['year', 'month', 'custom', 'all'] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];

/** What the URL of the stats screen holds. A custom date is '' while the field is empty. */
export type StatsPeriod =
  | { kind: 'year'; year: number }
  | { kind: 'month'; month: string }
  | { kind: 'custom'; from: string; to: string }
  | { kind: 'all' };

export type DateRange = { from?: string; to?: string };
export type DayPages = { date: string; pages: number };

const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const yearOf = (date: string) => Number(date.slice(0, 4));

/** The local date of `now` in a time zone, as YYYY-MM-DD. */
export function localToday(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function isDate(value: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = time(value);
  return !Number.isNaN(ms) && iso(ms) === value && yearOf(value) >= MIN_YEAR && value <= today;
}

/** The period of one kind that the screen opens with. */
export function defaultPeriod(kind: PeriodKind, today: string): StatsPeriod {
  if (kind === 'year') return { kind, year: yearOf(today) };
  if (kind === 'month') return { kind, month: today.slice(0, 7) };
  if (kind === 'custom') return { kind, from: `${yearOf(today)}-01-01`, to: today };
  return { kind };
}

/** An invalid value counts as the default of that parameter. */
export function parsePeriod(search: URLSearchParams, today: string): StatsPeriod {
  const kind = PERIOD_KINDS.find((k) => k === search.get('period')) ?? 'year';
  if (kind === 'year') {
    const year = Number(search.get('year'));
    const valid = Number.isInteger(year) && year >= MIN_YEAR && year <= yearOf(today);
    return valid ? { kind, year } : defaultPeriod(kind, today);
  }
  if (kind === 'month') {
    const month = search.get('month') ?? '';
    return isDate(`${month}-01`, today) ? { kind, month } : defaultPeriod(kind, today);
  }
  if (kind === 'custom') {
    const fallback = { from: `${yearOf(today)}-01-01`, to: today };
    const read = (name: 'from' | 'to') => {
      const value = search.get(name);
      if (value === '') return '';
      return value !== null && isDate(value, today) ? value : fallback[name];
    };
    return { kind, from: read('from'), to: read('to') };
  }
  return { kind };
}

export function periodHref(period: StatsPeriod, today: string): string {
  if (period.kind === 'year' && period.year === yearOf(today)) return STATS_ROUTE;
  const { kind, ...values } = period;
  const search = new URLSearchParams({ period: kind });
  for (const [name, value] of Object.entries(values)) search.set(name, String(value));
  return `${STATS_ROUTE}?${search.toString()}`;
}

/** The dates to ask the API for. `{}` is all time; null is a custom range that cannot be asked. */
export function periodRange(period: StatsPeriod): DateRange | null {
  if (period.kind === 'year') return { from: `${period.year}-01-01`, to: `${period.year}-12-31` };
  if (period.kind === 'month') {
    const [year = 0, month = 1] = period.month.split('-').map(Number);
    return { from: `${period.month}-01`, to: iso(Date.UTC(year, month, 0)) };
  }
  if (period.kind === 'custom') {
    const { from, to } = period;
    return from && to && from <= to ? { from, to } : null;
  }
  return {};
}

export function isDaily(period: StatsPeriod): boolean {
  if (period.kind === 'month') return true;
  if (period.kind !== 'custom') return false;
  const range = periodRange(period);
  if (!range?.from || !range.to) return false;
  return (time(range.to) - time(range.from)) / DAY_MS + 1 <= DAILY_MAX_DAYS;
}

/** Every day of the range, with zero for a day without a session. */
export function fillDays(from: string, to: string, days: DayPages[]): DayPages[] {
  const pages = new Map(days.map((day) => [day.date, day.pages]));
  const filled: DayPages[] = [];
  for (let ms = time(from); ms <= time(to); ms += DAY_MS) {
    const date = iso(ms);
    filled.push({ date, pages: pages.get(date) ?? 0 });
  }
  return filled;
}

/** The years of the dropdown, newest first: no gaps, and always the selected one. */
export function yearOptions(
  data: { months: { month: string }[]; booksPerYear: { year: number }[] },
  today: string,
  selected = yearOf(today),
): number[] {
  const first = Math.min(
    selected,
    yearOf(today),
    ...data.months.slice(0, 1).map((m) => yearOf(m.month)),
    ...data.booksPerYear.slice(0, 1).map((b) => b.year),
  );
  return Array.from({ length: yearOf(today) - first + 1 }, (_, i) => yearOf(today) - i);
}
