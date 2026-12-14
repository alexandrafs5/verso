import { describe, expect, it } from 'vitest';
import {
  buildCoverPath,
  isCoverPathOwnedBy,
  maxManualYear,
  normalizeAuthors,
  parseManualIsbn,
  squeeze,
} from './manual-book';

describe('squeeze', () => {
  it('trims and collapses inner whitespace', () => {
    expect(squeeze('  Gabriel   García \n Márquez ')).toBe('Gabriel García Márquez');
  });
});

describe('normalizeAuthors', () => {
  it('keeps form order, drops blanks and case-insensitive duplicates', () => {
    expect(normalizeAuthors(['Ana  Ruiz', '', ' ana ruiz ', 'Luis', '  '])).toEqual([
      'Ana Ruiz',
      'Luis',
    ]);
  });
});

describe('maxManualYear', () => {
  it('is next year', () => {
    expect(maxManualYear(new Date('2026-12-31T23:00:00Z'))).toBe(2027);
  });
});

describe('parseManualIsbn', () => {
  it('converts a valid ISBN-10 to ISBN-13', () => {
    expect(parseManualIsbn('0-306-40615-2')).toEqual({
      isbn10: '0306406152',
      isbn13: '9780306406157',
    });
  });

  it('accepts an X check digit', () => {
    expect(parseManualIsbn('080442957X')).toEqual({
      isbn10: '080442957X',
      isbn13: '9780804429573',
    });
  });

  it('derives ISBN-10 from a 978 ISBN-13', () => {
    expect(parseManualIsbn('978-0-306-40615-7')).toEqual({
      isbn10: '0306406152',
      isbn13: '9780306406157',
    });
  });

  it('keeps a 979 ISBN-13 with no ISBN-10', () => {
    expect(parseManualIsbn('9791034300006')?.isbn10).toBeNull();
  });

  it('rejects a wrong checksum, a wrong length and text', () => {
    expect(parseManualIsbn('0306406153')).toBeNull();
    expect(parseManualIsbn('9780306406158')).toBeNull();
    expect(parseManualIsbn('12345')).toBeNull();
    expect(parseManualIsbn('not an isbn')).toBeNull();
  });
});

describe('cover paths', () => {
  it('builds covers/{user}/{id}.{ext} from the content type', () => {
    expect(buildCoverPath('u1', 'image/jpeg', 'abc')).toBe('covers/u1/abc.jpg');
    expect(buildCoverPath('u1', 'image/png', 'abc')).toBe('covers/u1/abc.png');
    expect(buildCoverPath('u1', 'image/webp', 'abc')).toBe('covers/u1/abc.webp');
  });

  it('accepts only the owner folder with one safe segment', () => {
    expect(isCoverPathOwnedBy('u1', 'covers/u1/abc-1.png')).toBe(true);
    expect(isCoverPathOwnedBy('u1', 'covers/u2/abc.png')).toBe(false);
    expect(isCoverPathOwnedBy('u1', 'avatars/u1/abc.webp')).toBe(false);
    expect(isCoverPathOwnedBy('u1', 'covers/u1/../u2/abc.png')).toBe(false);
    expect(isCoverPathOwnedBy('u1', 'covers/u1/a/b.png')).toBe(false);
    expect(isCoverPathOwnedBy('u1', 'covers/u1/abc.gif')).toBe(false);
    expect(isCoverPathOwnedBy('u1', 'covers/u1/')).toBe(false);
  });
});
