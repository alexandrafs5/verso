import { describe, expect, it } from 'vitest';
import { dayRows, monthRows } from './chart-rows';

describe('chart rows', () => {
  it('labels days by number inside one month, and with the month across two', () => {
    expect(dayRows([{ date: '2026-03-05', pages: 12 }], 'en')[0]).toEqual({
      key: '2026-03-05',
      label: '5',
      name: 'Mar 5, 2026',
      value: 12,
    });
    const days = [
      { date: '2026-03-31', pages: 0 },
      { date: '2026-04-01', pages: 1 },
    ];
    expect(dayRows(days, 'en').map((row) => row.label)).toEqual(['Mar 31', 'Apr 1']);
  });

  it('adds the year to month labels when the months cross a year', () => {
    const value = () => 3;
    expect(monthRows([{ month: '2026-01' }], 'en', value)[0]).toMatchObject({
      label: 'Jan',
      name: 'January 2026',
      value: 3,
    });
    const months = [{ month: '2025-12' }, { month: '2026-01' }];
    expect(monthRows(months, 'en', value).map((row) => row.label)).toEqual(['Dec 25', 'Jan 26']);
  });
});
