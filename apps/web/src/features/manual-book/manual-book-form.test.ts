import { describe, expect, it } from 'vitest';
import { buildManualBookInput, coverProblem, EMPTY_FORM } from './manual-book-form';

const NOW = new Date('2026-12-12T12:00:00');
const valid = { ...EMPTY_FORM, title: ' Rayuela ', authors: [{ value: ' Julio Cortázar ' }] };

describe('buildManualBookInput', () => {
  it('builds a minimal input and leaves blank fields out', () => {
    const result = buildManualBookInput(valid, NOW);
    expect(result).toEqual({ ok: true, input: { title: 'Rayuela', authors: ['Julio Cortázar'] } });
  });

  it('reads numbers, series and genres', () => {
    const result = buildManualBookInput(
      {
        ...valid,
        pageCount: '600',
        year: '1963',
        seriesName: ' Saga ',
        seriesPosition: '2,5',
        genres: ['fiction'],
        language: 'es',
      },
      NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      input: {
        pageCount: 600,
        year: 1963,
        series: { name: 'Saga', position: 2.5 },
        genres: ['fiction'],
        language: 'es',
      },
    });
  });

  it('flags a missing title and no author', () => {
    const result = buildManualBookInput({ ...EMPTY_FORM }, NOW);
    expect(result).toEqual({ ok: false, errors: { title: true, authors: true } });
  });

  it('flags a page count that is not a whole number or is 0', () => {
    expect(buildManualBookInput({ ...valid, pageCount: '12.5' }, NOW)).toMatchObject({
      ok: false,
      errors: { pageCount: true },
    });
    expect(buildManualBookInput({ ...valid, pageCount: '0' }, NOW)).toMatchObject({
      ok: false,
      errors: { pageCount: true },
    });
  });

  it('allows next year and flags the year after', () => {
    expect(buildManualBookInput({ ...valid, year: '2027' }, NOW).ok).toBe(true);
    expect(buildManualBookInput({ ...valid, year: '2028' }, NOW)).toMatchObject({
      ok: false,
      errors: { year: true },
    });
  });

  it('flags a series number without a series name and a bad number', () => {
    expect(buildManualBookInput({ ...valid, seriesPosition: '3' }, NOW)).toMatchObject({
      ok: false,
      errors: { seriesName: true },
    });
    expect(
      buildManualBookInput({ ...valid, seriesName: 'S', seriesPosition: 'x' }, NOW),
    ).toMatchObject({ ok: false, errors: { seriesPosition: true } });
  });
});

describe('coverProblem', () => {
  it('accepts JPEG, PNG and WebP up to 2 MiB', () => {
    expect(coverProblem({ type: 'image/png', size: 1000 })).toBeNull();
    expect(coverProblem({ type: 'image/webp', size: 2 * 1024 * 1024 })).toBeNull();
  });

  it('flags another type, an oversized file and an empty file', () => {
    expect(coverProblem({ type: 'image/gif', size: 10 })).toBe('type');
    expect(coverProblem({ type: 'image/png', size: 2 * 1024 * 1024 + 1 })).toBe('size');
    expect(coverProblem({ type: 'image/png', size: 0 })).toBe('size');
  });
});
