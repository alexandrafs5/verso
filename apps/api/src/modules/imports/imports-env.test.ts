import { describe, expect, it } from 'vitest';
import { loadImportRowIntervalMs } from './imports-env.js';

describe('loadImportRowIntervalMs', () => {
  it('defaults to 1000', () => {
    expect(loadImportRowIntervalMs({})).toBe(1000);
    expect(loadImportRowIntervalMs({ IMPORT_ROW_INTERVAL_MS: '' })).toBe(1000);
  });
  it('accepts 0 and positive integers', () => {
    expect(loadImportRowIntervalMs({ IMPORT_ROW_INTERVAL_MS: '0' })).toBe(0);
    expect(loadImportRowIntervalMs({ IMPORT_ROW_INTERVAL_MS: '250' })).toBe(250);
  });
  it('rejects negative, fractional and non-numeric values', () => {
    for (const value of ['-1', '1.5', 'abc']) {
      expect(() => loadImportRowIntervalMs({ IMPORT_ROW_INTERVAL_MS: value })).toThrow(
        /IMPORT_ROW_INTERVAL_MS/,
      );
    }
  });
});
