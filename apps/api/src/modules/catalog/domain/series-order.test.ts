import { describe, expect, it } from 'vitest';
import { orderSeriesMembers } from './series-order';

const member = (olWorkKey: string, position: number | null, year: number | null) => ({
  olWorkKeys: [olWorkKey],
  position,
  year,
});

describe('orderSeriesMembers', () => {
  it('orders by number, decimals included, then the unnumbered by year', () => {
    const out = orderSeriesMembers([
      member('undated', null, null),
      member('two', 2, 1998),
      member('late', null, 2016),
      member('half', 0.5, 2008),
      member('early', null, 2001),
      member('one', 1, 1997),
    ]);
    expect(out.map((m) => m.olWorkKeys[0])).toEqual([
      'half',
      'one',
      'two',
      'early',
      'late',
      'undated',
    ]);
  });
});
