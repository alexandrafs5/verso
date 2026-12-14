import { type AuthorDetail, mapWorkGenres, type WorkDetail } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { applyAuthorEnrichment, applyEnrichment } from './enrichment-merge';

const detail: WorkDetail = {
  ref: 'ol:OL1W',
  title: 'The Great Gatsby',
  subtitle: null,
  description: 'From Open Library.',
  descriptionSource: null,
  firstPublishYear: 1920,
  coverUrl: null,
  authors: [],
  genres: [],
  series: null,
  source: 'OPEN_LIBRARY',
  libraryStatus: null,
};
const summary = { text: 'Una novela.', url: 'https://es.wikipedia.org/wiki/X' };
const extra = { year: 1925, genres: ['historical novel', 'tragedy'], series: null, summary };

describe('applyEnrichment', () => {
  it('leaves the work as it is without a match', () => {
    expect(applyEnrichment(detail, null)).toBe(detail);
  });

  it('takes the summary with its source, and the year', () => {
    expect(applyEnrichment(detail, extra)).toMatchObject({
      description: 'Una novela.',
      descriptionSource: { name: 'WIKIPEDIA', url: summary.url },
      firstPublishYear: 1925,
    });
  });

  it('keeps our text and year when the source has none', () => {
    const out = applyEnrichment(detail, { year: null, genres: [], series: null, summary: null });
    expect(out).toMatchObject({
      description: 'From Open Library.',
      descriptionSource: null,
      firstPublishYear: 1920,
    });
  });

  it('puts its series before the one from subjects', () => {
    const tagged = { ...detail, series: { id: 'ol:Saga', name: 'Saga', position: null } };
    const series = { id: 'Q8337', name: 'Harry Potter', position: 2 };
    expect(applyEnrichment(tagged, extra).series).toEqual(tagged.series);
    expect(applyEnrichment(tagged, { ...extra, series }).series).toEqual({
      id: 'wd:Q8337',
      name: 'Harry Potter',
      position: 2,
    });
  });

  it('adds a genre of the fixed list only when ours give no chip', () => {
    expect(mapWorkGenres(applyEnrichment(detail, extra).genres).map((c) => c.slug)).toEqual([
      'historical-fiction',
    ]);
    const own = { ...detail, genres: ['Romance'] };
    expect(applyEnrichment(own, extra).genres).toEqual(['Romance']);
  });
});

describe('applyAuthorEnrichment', () => {
  const author: AuthorDetail = {
    ref: 'ol:OL1A',
    name: 'Juan Rulfo',
    bio: 'From Open Library.',
    bioSource: null,
    birthYear: 1918,
    deathYear: null,
    photoUrl: 'https://covers.openlibrary.org/a/id/1-M.jpg',
    photoSource: null,
    works: [],
    moreWorks: [],
  };

  it('leaves the author as it is without a match', () => {
    expect(applyAuthorEnrichment(author, null)).toBe(author);
  });

  it('takes biography, photo and years with their sources, and keeps what is missing', () => {
    const photo = {
      url: 'https://commons.wikimedia.org/a',
      pageUrl: 'https://commons.wikimedia.org/b',
    };
    expect(
      applyAuthorEnrichment(author, { birthYear: 1917, deathYear: 1986, photo, summary: null }),
    ).toMatchObject({
      bio: 'From Open Library.',
      bioSource: null,
      birthYear: 1917,
      deathYear: 1986,
      photoUrl: photo.url,
      photoSource: { name: 'WIKIMEDIA_COMMONS', url: photo.pageUrl },
    });
  });
});
