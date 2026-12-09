import { describe, expect, it } from 'vitest';
import {
  effectiveUnit,
  logFormSchema,
  previewBp,
  sessionHelper,
  toLogBody,
  type ProgressScale,
} from './progress-form';

const pages: ProgressScale = { unit: 'PAGES', pageCount: 300 };
const percent: ProgressScale = { unit: 'PERCENT', pageCount: null };
const parse = (scale: ProgressScale, value: string, date = '2026-12-09') =>
  logFormSchema(scale, '2026-12-09').safeParse({ value, date });

describe('effectiveUnit', () => {
  it('is pages only with a page count', () => {
    expect(effectiveUnit('PAGES', 300)).toBe('PAGES');
    expect(effectiveUnit('PAGES', null)).toBe('PERCENT');
    expect(effectiveUnit('PAGES', 0)).toBe('PERCENT');
    expect(effectiveUnit('PERCENT', 300)).toBe('PERCENT');
  });
});

describe('logFormSchema', () => {
  it('accepts a page up to the page count and a percent up to 100', () => {
    expect(parse(pages, '0').success).toBe(true);
    expect(parse(pages, '300').success).toBe(true);
    expect(parse(percent, '100').success).toBe(true);
  });

  it.each([
    [pages, '', 'valueRequired'],
    [pages, '  ', 'valueRequired'],
    [pages, '12.5', 'valueInvalid'],
    [pages, '-3', 'valueInvalid'],
    [pages, 'abc', 'valueInvalid'],
    [pages, '301', 'valueTooHigh'],
    [percent, '101', 'valueTooHigh'],
  ])('rejects %j %j with %s', (scale, value, message) => {
    const result = parse(scale, value);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });

  it('needs a date', () => {
    expect(parse(pages, '5', '').error?.issues[0]?.message).toBe('dateRequired');
  });
});

describe('toLogBody', () => {
  const today = '2026-12-09';

  it('sends a page in pages and basis points in percent, never both', () => {
    expect(toLogBody(pages, { value: '150', date: today }, today)).toEqual({ page: 150 });
    expect(toLogBody(percent, { value: '25', date: today }, today)).toEqual({ percentBp: 2500 });
  });

  it('sends the date only for a past day', () => {
    expect(toLogBody(pages, { value: '150', date: '2026-12-01' }, today)).toEqual({
      page: 150,
      localDate: '2026-12-01',
    });
  });
});

describe('previewBp', () => {
  it('converts a page and a percent to basis points', () => {
    expect(previewBp(pages, '150')).toBe(5000);
    expect(previewBp(percent, '25')).toBe(2500);
  });

  it('is null for an invalid or too high value', () => {
    expect(previewBp(pages, '')).toBeNull();
    expect(previewBp(pages, '301')).toBeNull();
    expect(previewBp(percent, '1.5')).toBeNull();
  });
});

describe('sessionHelper', () => {
  const current = { percentBp: 5000, currentPage: 150 };

  it('counts the pages since the last position', () => {
    expect(sessionHelper(pages, '182', current)).toEqual({ kind: 'pages', amount: 32 });
  });

  it('shows 0 for a lower position', () => {
    expect(sessionHelper(pages, '100', current)).toEqual({ kind: 'pages', amount: 0 });
  });

  it('counts percent points in percent', () => {
    expect(sessionHelper(percent, '60', current)).toEqual({ kind: 'percent', amount: 10 });
  });

  it('says nothing without a previous position or a valid value', () => {
    expect(sessionHelper(pages, '10', { percentBp: 0, currentPage: null })).toBeNull();
    expect(sessionHelper(percent, '10', { percentBp: 0, currentPage: null })).toBeNull();
    expect(sessionHelper(pages, '', current)).toBeNull();
  });
});

describe('logFormSchema date', () => {
  it('rejects a day after today and accepts a past day', () => {
    expect(parse(pages, '5', '2026-12-10').error?.issues[0]?.message).toBe('dateFuture');
    expect(parse(pages, '5', '2026-11-01').success).toBe(true);
  });
});
