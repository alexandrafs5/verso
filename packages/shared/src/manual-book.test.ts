import { describe, expect, it } from 'vitest';
import {
  createManualBookSchema,
  MANUAL_COVER_MAX_BYTES,
  manualCoverUploadRequestSchema,
} from './manual-book';

const base = { title: 'A Book', authors: ['Ana'] };

describe('createManualBookSchema', () => {
  it('accepts a title and one author, trimming both', () => {
    const parsed = createManualBookSchema.parse({ title: '  A Book ', authors: [' Ana '] });
    expect(parsed).toEqual({ title: 'A Book', authors: ['Ana'] });
  });

  it('rejects a missing title, a blank title and no authors', () => {
    expect(createManualBookSchema.safeParse({ authors: ['Ana'] }).success).toBe(false);
    expect(createManualBookSchema.safeParse({ ...base, title: '   ' }).success).toBe(false);
    expect(createManualBookSchema.safeParse({ ...base, authors: [] }).success).toBe(false);
    expect(createManualBookSchema.safeParse({ ...base, authors: ['  '] }).success).toBe(false);
  });

  it('rejects more than 10 authors and more than 5 genres', () => {
    const many = Array.from({ length: 11 }, (_, i) => `Author ${i}`);
    expect(createManualBookSchema.safeParse({ ...base, authors: many }).success).toBe(false);
    const genres = ['fantasy', 'mystery', 'thriller', 'science-fiction', 'historical-fiction'];
    expect(createManualBookSchema.safeParse({ ...base, genres }).success).toBe(true);
    expect(
      createManualBookSchema.safeParse({ ...base, genres: [...genres, 'fantasy'] }).success,
    ).toBe(false);
  });

  it('rejects a genre outside the fixed list', () => {
    expect(createManualBookSchema.safeParse({ ...base, genres: ['made-up'] }).success).toBe(false);
  });

  it('bounds page count, year and language', () => {
    expect(createManualBookSchema.safeParse({ ...base, pageCount: 0 }).success).toBe(false);
    expect(createManualBookSchema.safeParse({ ...base, pageCount: 1.5 }).success).toBe(false);
    expect(createManualBookSchema.safeParse({ ...base, year: 10000 }).success).toBe(false);
    expect(createManualBookSchema.safeParse({ ...base, language: 'esp' }).success).toBe(false);
    expect(createManualBookSchema.safeParse({ ...base, language: 'es' }).success).toBe(true);
  });

  it('needs a series name when a series is sent', () => {
    expect(createManualBookSchema.safeParse({ ...base, series: { position: 2 } }).success).toBe(
      false,
    );
    expect(
      createManualBookSchema.safeParse({ ...base, series: { name: 'Saga', position: 2.5 } })
        .success,
    ).toBe(true);
  });
});

describe('manualCoverUploadRequestSchema', () => {
  it('accepts JPEG, PNG and WebP up to 2 MiB', () => {
    for (const contentType of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(
        manualCoverUploadRequestSchema.safeParse({ contentType, size: MANUAL_COVER_MAX_BYTES })
          .success,
      ).toBe(true);
    }
  });

  it('rejects other types, an empty file and a file over 2 MiB', () => {
    const ok = { contentType: 'image/png', size: 100 };
    expect(
      manualCoverUploadRequestSchema.safeParse({ ...ok, contentType: 'image/gif' }).success,
    ).toBe(false);
    expect(manualCoverUploadRequestSchema.safeParse({ ...ok, size: 0 }).success).toBe(false);
    expect(
      manualCoverUploadRequestSchema.safeParse({ ...ok, size: MANUAL_COVER_MAX_BYTES + 1 }).success,
    ).toBe(false);
  });
});
