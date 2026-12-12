import { describe, expect, it } from 'vitest';
import {
  addToLibraryBodySchema,
  bookStatusSchema,
  libraryItemSchema,
  libraryQuerySchema,
  libraryStatusSchema,
  tagColorSchema,
  updateLibraryBodySchema,
  archivedQuerySchema,
  archivedResponseSchema,
  hiddenItemSchema,
  hiddenQuerySchema,
  hiddenResponseSchema,
} from './library.js';

describe('bookStatusSchema', () => {
  it.each(['READING', 'READ', 'WANT_TO_READ', 'ABANDONED'])('accepts %s', (status) => {
    expect(bookStatusSchema.parse(status)).toBe(status);
  });

  it('rejects any other string', () => {
    expect(bookStatusSchema.safeParse('PAUSED').success).toBe(false);
    expect(bookStatusSchema.safeParse('read').success).toBe(false);
  });
});

describe('tagColorSchema', () => {
  it.each(['WINE', 'TOBACCO', 'BRASS', 'FOREST', 'NAVY', 'OXBLOOD', 'SLATE', 'SAND'])(
    'accepts %s',
    (color) => {
      expect(tagColorSchema.parse(color)).toBe(color);
    },
  );

  it('rejects any other string', () => {
    expect(tagColorSchema.safeParse('PINK').success).toBe(false);
    expect(tagColorSchema.safeParse('wine').success).toBe(false);
  });
});

const UUID = '0190f0f0-1234-7abc-8def-0123456789ab';

const status = { userBookId: UUID, status: 'READ', readCount: 1, editionRef: 'ol:OL1M' };

describe('libraryStatusSchema', () => {
  it('accepts an Open Library or a local edition ref', () => {
    expect(libraryStatusSchema.parse(status)).toEqual(status);
    expect(libraryStatusSchema.safeParse({ ...status, editionRef: UUID }).success).toBe(true);
  });

  it('rejects a bad id, count or edition ref', () => {
    expect(libraryStatusSchema.safeParse({ ...status, userBookId: 'x' }).success).toBe(false);
    expect(libraryStatusSchema.safeParse({ ...status, readCount: -1 }).success).toBe(false);
    expect(libraryStatusSchema.safeParse({ ...status, editionRef: 'ol:OL1W' }).success).toBe(false);
  });
});

describe('libraryQuerySchema', () => {
  it('fills the defaults', () => {
    expect(libraryQuerySchema.parse({})).toEqual({ sort: 'added', limit: 24 });
  });

  it('splits the tag ids and reads the limit as a number', () => {
    const query = libraryQuerySchema.parse({ tags: `${UUID},${UUID}`, limit: '60' });
    expect(query.tags).toEqual([UUID, UUID]);
    expect(query.limit).toBe(60);
  });

  it.each(['added', 'title', 'author', 'rating', 'progress', 'finished'])(
    'accepts the sort %s',
    (sort) => {
      expect(libraryQuerySchema.parse({ sort }).sort).toBe(sort);
    },
  );

  it.each([
    { status: 'PAUSED' },
    { sort: 'year' },
    { tags: '' },
    { tags: 'not-a-uuid' },
    { tags: `${UUID},` },
    { tags: [UUID, UUID] },
    { tags: Array.from({ length: 51 }, () => UUID).join(',') },
    { cursor: '' },
    { limit: '0' },
    { limit: '61' },
    { limit: 'ten' },
  ])('rejects %j', (query) => {
    expect(libraryQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('libraryItemSchema', () => {
  const item = {
    ...status,
    status: 'READING',
    workRef: UUID,
    title: 'Pedro Páramo',
    authors: ['Juan Rulfo'],
    coverUrl: null,
    rating: null,
    hiddenFromProfile: false,
    addedAt: '2026-12-08T10:00:00.000Z',
    finishedOn: null,
    progress: {
      percentBp: 5000,
      unit: 'PERCENT',
      style: 'PERCENT',
      currentPage: null,
      pageCount: null,
    },
    tags: [],
  };

  it('accepts a book being read', () => {
    expect(libraryItemSchema.parse(item)).toEqual(item);
  });

  it('rejects a rating or a percentage out of range', () => {
    expect(libraryItemSchema.safeParse({ ...item, rating: 101 }).success).toBe(false);
    const progress = { ...item.progress, percentBp: 10001 };
    expect(libraryItemSchema.safeParse({ ...item, progress }).success).toBe(false);
  });
});

describe('updateLibraryBodySchema', () => {
  it('accepts a status', () => {
    expect(updateLibraryBodySchema.parse({ status: 'READ' })).toEqual({ status: 'READ' });
  });

  it('accepts an edition, alone or with a status', () => {
    expect(updateLibraryBodySchema.safeParse({ editionRef: 'ol:OL1M' }).success).toBe(true);
    const both = { status: 'READ', editionRef: UUID };
    expect(updateLibraryBodySchema.parse(both)).toEqual(both);
    expect(updateLibraryBodySchema.safeParse({ editionRef: 'ol:OL1W' }).success).toBe(false);
  });

  it('accepts a progress style, alone or with a status', () => {
    expect(updateLibraryBodySchema.parse({ progressStyle: 'PERCENT' })).toEqual({
      progressStyle: 'PERCENT',
    });
    expect(
      updateLibraryBodySchema.safeParse({ status: 'READING', progressStyle: 'PAGES' }).success,
    ).toBe(true);
    expect(updateLibraryBodySchema.safeParse({ progressStyle: 'WORDS' }).success).toBe(false);
  });

  it('rejects a missing or unknown status', () => {
    expect(updateLibraryBodySchema.safeParse({}).success).toBe(false);
    expect(updateLibraryBodySchema.safeParse({ status: 'PAUSED' }).success).toBe(false);
  });
});

describe('addToLibraryBodySchema', () => {
  const body = { workRef: 'ol:OL1W', status: 'READ' };
  const parse = (extra: object) => addToLibraryBodySchema.safeParse({ ...body, ...extra });

  it('accepts a body without edition or dates', () => {
    expect(parse({}).success).toBe(true);
    expect(parse({ status: 'WANT_TO_READ' }).success).toBe(true);
  });

  it('accepts either date, both, or the same day', () => {
    expect(parse({ startedOn: '2025-01-02' }).success).toBe(true);
    expect(parse({ finishedOn: '2025-01-02' }).success).toBe(true);
    expect(parse({ startedOn: '2025-01-02', finishedOn: '2025-02-10' }).success).toBe(true);
    expect(parse({ startedOn: '2025-01-02', finishedOn: '2025-01-02' }).success).toBe(true);
    expect(parse({ finishedOn: '2024-02-29' }).success).toBe(true);
  });

  it.each(['2025-02-29', '2025-13-01', '2025-1-2', '2025-01-02T00:00:00Z', '0000-01-01', ''])(
    'rejects the date %j',
    (date) => {
      expect(parse({ finishedOn: date }).success).toBe(false);
    },
  );

  it('rejects a start after the finish', () => {
    expect(parse({ startedOn: '2025-02-10', finishedOn: '2025-01-02' }).success).toBe(false);
  });

  it.each(['WANT_TO_READ', 'READING', 'ABANDONED'])('rejects dates with status %s', (value) => {
    expect(parse({ status: value, startedOn: '2025-01-02' }).success).toBe(false);
    expect(parse({ status: value, finishedOn: '2025-01-02' }).success).toBe(false);
  });

  it('rejects a missing status or a bad ref', () => {
    expect(addToLibraryBodySchema.safeParse({ workRef: 'nope' }).success).toBe(false);
    expect(parse({ workRef: 'OL1W' }).success).toBe(false);
    expect(parse({ editionRef: 'ol:OL1W' }).success).toBe(false);
  });
});

describe('archived books schemas', () => {
  it('defaults and bounds the page size', () => {
    expect(archivedQuerySchema.parse({})).toEqual({ limit: 24 });
    expect(archivedQuerySchema.parse({ limit: '60' }).limit).toBe(60);
    for (const limit of ['0', '61', 'x']) {
      expect(archivedQuerySchema.safeParse({ limit }).success).toBe(false);
    }
    expect(archivedQuerySchema.safeParse({ cursor: '' }).success).toBe(false);
  });

  it('parses a response', () => {
    const item = {
      userBookId: '01890a5d-ac96-774b-bcce-b302099a8057',
      workRef: '01890a5d-ac96-774b-bcce-b302099a8058',
      title: 'Pedro Páramo',
      authors: ['Juan Rulfo'],
      coverUrl: null,
      archivedAt: '2026-12-08T10:00:00.000Z',
    };
    expect(archivedResponseSchema.parse({ items: [item], nextCursor: null }).items).toEqual([item]);
  });
});

describe('updateLibraryBodySchema rating (SPEC 28)', () => {
  it('accepts 0 to 100 and null', () => {
    for (const rating of [0, 80, 100, null]) {
      expect(updateLibraryBodySchema.safeParse({ rating }).success).toBe(true);
    }
  });

  it('rejects out of range and fractions', () => {
    for (const rating of [-1, 101, 1.5, '80']) {
      expect(updateLibraryBodySchema.safeParse({ rating }).success).toBe(false);
    }
  });
});

describe('hidden list schemas (SPEC 44)', () => {
  it('pages like the archived list', () => {
    expect(hiddenQuerySchema.parse({})).toEqual({ limit: 24 });
    expect(hiddenQuerySchema.safeParse({ limit: '61' }).success).toBe(false);
  });

  it('accepts a page of items', () => {
    const item = {
      userBookId: '00000000-0000-4000-8000-000000000001',
      workRef: '00000000-0000-4000-8000-000000000002',
      title: 'Dracula',
      authors: ['Bram Stoker'],
      coverUrl: null,
    };
    expect(hiddenResponseSchema.safeParse({ items: [item], nextCursor: null }).success).toBe(true);
    expect(hiddenItemSchema.safeParse({ ...item, workRef: 'nope' }).success).toBe(false);
  });
});
