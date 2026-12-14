import { libraryExportSchema } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { type ExportParts, toLibraryExport } from './library-document.js';

const entry = (n: number) => ({
  userBookId: `book-${n}`,
  workId: `work-${n}`,
  editionId: `edition-${n}`,
  status: 'READ' as const,
  rating: null,
  addedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
  hiddenFromProfile: false,
  annotationVisibility: 'INHERIT' as const,
  tags: [],
});

const catalog = {
  title: 'Emma',
  subtitle: null,
  authors: ['Jane Austen'],
  firstPublishYear: 1815,
  edition: {
    isbn10: null,
    isbn13: null,
    publisher: null,
    publishYear: null,
    language: null,
    pageCount: null,
  },
};

const parts: ExportParts = {
  library: {
    books: [entry(1), entry(2)],
    tags: [{ name: 'unused', color: 'SLATE' }],
    goals: [{ year: 2026, targetBooks: 10 }],
    favorites: [
      { position: 1, workId: 'work-1' },
      { position: 2, workId: 'work-gone' },
    ],
  },
  catalog: new Map([['edition-1', catalog]]),
  readings: new Map(),
  annotations: new Map(),
  reviews: new Map(),
};

describe('toLibraryExport', () => {
  const document = toLibraryExport(parts, new Date('2026-12-12T10:00:00.000Z'));

  it('matches the file schema and holds no internal id', () => {
    expect(libraryExportSchema.parse(document)).toEqual(document);
    expect(JSON.stringify(document)).not.toMatch(/book-1|work-1|edition-1/);
  });

  it('leaves out a book and a favorite without catalog data', () => {
    expect(document.books).toHaveLength(1);
    expect(document.books[0]).toMatchObject({ title: 'Emma', review: null, readings: [] });
    expect(document.favorites).toEqual([{ position: 1, title: 'Emma' }]);
  });
});
