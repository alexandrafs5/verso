import { describe, expect, it } from 'vitest';
import { exportQuerySchema, libraryExportSchema } from './exports';

describe('exportQuerySchema', () => {
  it('accepts csv and json', () => {
    expect(exportQuerySchema.parse({ format: 'csv' })).toEqual({ format: 'csv' });
    expect(exportQuerySchema.parse({ format: 'json' })).toEqual({ format: 'json' });
  });

  it('rejects a missing, unknown or extra parameter', () => {
    for (const query of [{}, { format: 'xml' }, { format: 'csv', all: '1' }]) {
      expect(exportQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});

describe('libraryExportSchema', () => {
  it('accepts an empty library', () => {
    const empty = {
      version: 1,
      exportedAt: '2026-12-12T00:00:00.000Z',
      books: [],
      tags: [],
      goals: [],
      favorites: [],
    };
    expect(libraryExportSchema.parse(empty)).toEqual(empty);
  });
});
