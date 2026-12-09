import { describe, expect, it } from 'vitest';
import { type LedgerSession, SessionLedger, suggestFinish } from './session-ledger.js';

let counter = 0;
function session(
  localDate: string,
  to: { page?: number; bp?: number },
  extra: Partial<LedgerSession> = {},
): LedgerSession {
  counter += 1;
  const pageCount = extra.pageCount === undefined ? 300 : extra.pageCount;
  const toPercentBp = to.bp ?? (pageCount ? Math.round(((to.page ?? 0) / pageCount) * 10_000) : 0);
  return {
    id: `s${String(counter).padStart(3, '0')}`,
    localDate,
    createdAt: counter,
    pageCount,
    toPercentBp,
    toPage: to.page ?? null,
    ...extra,
  };
}

describe('SessionLedger', () => {
  it('has no position without sessions', () => {
    expect(SessionLedger.apply([])).toEqual({ rows: [], position: null });
  });

  it('starts the first session at 0 and chains the next ones', () => {
    const a = session('2026-12-01', { page: 150 });
    const b = session('2026-12-02', { page: 182 });
    const { rows, position } = SessionLedger.apply([a, b]);
    expect(rows[0]).toMatchObject({ fromPage: 0, fromPercentBp: 0, pagesRead: 150 });
    expect(rows[1]).toMatchObject({ fromPage: 150, fromPercentBp: 5000, pagesRead: 32 });
    expect(position).toEqual({ percentBp: rows[1]!.toPercentBp, currentPage: 182 });
  });

  it('orders by date, then creation time, whatever the input order', () => {
    const late = session('2026-12-03', { page: 90 });
    const early = session('2026-12-01', { page: 30 });
    const sameDayFirst = session('2026-12-02', { page: 50 });
    const sameDaySecond = session('2026-12-02', { page: 60 });
    const { rows } = SessionLedger.apply([sameDaySecond, late, early, sameDayFirst]);
    expect(rows.map((row) => row.id)).toEqual([
      early.id,
      sameDayFirst.id,
      sameDaySecond.id,
      late.id,
    ]);
  });

  it('keeps the position of the latest date when a session is backdated', () => {
    const recent = session('2026-12-05', { page: 200 });
    const backdated = session('2026-12-01', { page: 40 });
    const { rows, position } = SessionLedger.apply([recent, backdated]);
    expect(position?.currentPage).toBe(200);
    expect(rows[1]).toMatchObject({ fromPage: 40, pagesRead: 160 });
  });

  it('takes the position of the later session when two share a date', () => {
    const first = session('2026-12-01', { page: 100 });
    const second = session('2026-12-01', { page: 60 });
    const { rows, position } = SessionLedger.apply([second, first]);
    expect(rows.map((row) => row.id)).toEqual([first.id, second.id]);
    expect(position?.currentPage).toBe(60);
  });

  it('counts 0 pages when progress went backward', () => {
    const { rows } = SessionLedger.apply([
      session('2026-12-01', { page: 100 }),
      session('2026-12-02', { page: 80 }),
    ]);
    expect(rows[1]?.pagesRead).toBe(0);
  });

  it('has no pages without a page count', () => {
    const { rows, position } = SessionLedger.apply([
      session('2026-12-01', { bp: 2500 }, { pageCount: null }),
      session('2026-12-02', { bp: 4000 }, { pageCount: null }),
    ]);
    expect(rows[1]).toMatchObject({ fromPage: null, fromPercentBp: 2500, pagesRead: null });
    expect(position).toEqual({ percentBp: 4000, currentPage: null });
  });

  it('converts the earlier position with the session own page count after an edition change', () => {
    const before = session('2026-12-01', { page: 150 }); // 150/300 = 50%
    const after = session('2026-12-02', { page: 240 }, { pageCount: 400 }); // 60%
    const { rows } = SessionLedger.apply([before, after]);
    expect(rows[0]).toMatchObject({ pageCount: 300, pagesRead: 150 });
    expect(rows[1]).toMatchObject({ fromPage: 200, fromPercentBp: 5000, pagesRead: 40 });
  });

  it('does not change its input', () => {
    const input = [session('2026-12-02', { page: 20 }), session('2026-12-01', { page: 10 })];
    const copy = structuredClone(input);
    SessionLedger.apply(input);
    expect(input).toEqual(copy);
  });
});

describe('suggestFinish', () => {
  it('is true only at the end of the book', () => {
    expect(suggestFinish(10_000)).toBe(true);
    expect(suggestFinish(9999)).toBe(false);
    expect(suggestFinish(0)).toBe(false);
  });
});
