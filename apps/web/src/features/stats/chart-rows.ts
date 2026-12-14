import type { ChartRow } from './ChartPanel';
import type { DayPages } from './stats-period';

const format = (locale: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });

/** One bar per day. A range over two months names the month on the axis too. */
export function dayRows(days: DayPages[], locale: string): ChartRow[] {
  const oneMonth = days[0]?.date.slice(0, 7) === days.at(-1)?.date.slice(0, 7);
  const short = format(locale, oneMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' });
  const long = format(locale, { dateStyle: 'medium' });
  return days.map(({ date, pages }) => {
    const day = new Date(`${date}T00:00:00Z`);
    return { key: date, label: short.format(day), name: long.format(day), value: pages };
  });
}

/** One entry per month of `months[]`; the axis adds the year when there is more than one. */
export function monthRows<T extends { month: string }>(
  months: T[],
  locale: string,
  value: (month: T) => number,
): ChartRow[] {
  const oneYear = months[0]?.month.slice(0, 4) === months.at(-1)?.month.slice(0, 4);
  const short = format(locale, oneYear ? { month: 'short' } : { month: 'short', year: '2-digit' });
  const long = format(locale, { month: 'long', year: 'numeric' });
  return months.map((entry) => {
    const day = new Date(`${entry.month}-01T00:00:00Z`);
    return {
      key: entry.month,
      label: short.format(day),
      name: long.format(day),
      value: value(entry),
    };
  });
}
