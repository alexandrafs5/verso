import { describe, expect, it, vi } from 'vitest';
import { InMemoryExternalCache } from '../catalog/in-memory-external-cache.js';
import { WikimediaProvider } from './wikimedia.provider.js';

const value = (text: string) => ({ value: text });
const row = (extra: Record<string, unknown> = {}) => ({
  item: value('http://www.wikidata.org/entity/Q214371'),
  ...extra,
});
const sparql = (...bindings: unknown[]) => Response.json({ results: { bindings } });
const summary = (type = 'standard') =>
  Response.json({
    type,
    extract: 'Una novela de 1925.',
    content_urls: { desktop: { page: 'https://es.wikipedia.org/wiki/El_gran_Gatsby' } },
  });

function setup(respond: (url: string) => Response) {
  const fetchImpl = vi.fn((input: string | URL | Request) =>
    Promise.resolve(respond(String(input))),
  );
  const logger = { warn: vi.fn() };
  const provider = new WikimediaProvider({
    contact: 'test@verso.local',
    cache: new InMemoryExternalCache(),
    fetchImpl: fetchImpl as unknown as typeof fetch,
    logger,
  });
  return { provider, fetchImpl, logger };
}

const found = (url: string) =>
  url.startsWith('https://query.wikidata.org')
    ? sparql(
        row({ date: value('1953-01-01T00:00:00Z'), genreLabel: value('novel') }),
        row({
          date: value('1925-04-10T00:00:00Z'),
          genreLabel: value('tragedy'),
          esTitle: value('El gran Gatsby'),
        }),
      )
    : summary();

describe('WikimediaProvider', () => {
  it('gives the earliest year, the genres and the summary of the asked language', async () => {
    const { provider, fetchImpl } = setup(found);
    await expect(provider.findWork('OL468431W', 'es')).resolves.toEqual({
      year: 1925,
      genres: ['novel', 'tragedy'],
      series: null,
      summary: {
        text: 'Una novela de 1925.',
        url: 'https://es.wikipedia.org/wiki/El_gran_Gatsby',
      },
    });
    expect(String(fetchImpl.mock.calls[1]?.[0])).toBe(
      'https://es.wikipedia.org/api/rest_v1/page/summary/El_gran_Gatsby',
    );
  });

  it('ignores a date before year 1', async () => {
    const { provider } = setup(() => sparql(row({ date: value('-0700-01-01T00:00:00Z') })));
    expect((await provider.findWork('OL1W', 'en'))?.year).toBeNull();
  });

  it('gives the numbered series of a work', async () => {
    const series = (id: string, ordinal?: string) =>
      row({
        series: value(`http://www.wikidata.org/entity/${id}`),
        seriesLabel: value(`Series ${id}`),
        ...(ordinal ? { ordinal: value(ordinal) } : {}),
      });
    const { provider } = setup(() => sparql(series('Q1'), series('Q8337', '2')));
    expect((await provider.findWork('OL1W', 'en'))?.series).toEqual({
      id: 'Q8337',
      name: 'Series Q8337',
      position: 2,
    });
  });

  it('lists the books of a series, once each, with numbers and years', async () => {
    const member = (ol: string, extra: Record<string, unknown> = {}, item = ol) => ({
      item: value(item),
      name: value('Harry Potter'),
      ol: value(ol),
      ...extra,
    });
    const { provider, fetchImpl } = setup(() =>
      sparql(
        member('OL2W', { ordinal: value('0.5'), date: value('2008-01-01T00:00:00Z') }),
        member('OL2W', { ordinal: value('0.5'), date: value('2007-01-01T00:00:00Z') }),
        member('OL3W', { ordinal: value('1-3') }),
        member('OL4M', { ordinal: value('4') }),
        member('OL5W', {}, 'OL2W'),
      ),
    );
    const expected = {
      name: 'Harry Potter',
      members: [
        { olWorkKeys: ['OL2W', 'OL5W'], position: 0.5, year: 2007 },
        { olWorkKeys: ['OL3W'], position: null, year: null },
      ],
    };
    await expect(provider.listSeries('Q8337')).resolves.toEqual(expected);
    await expect(provider.listSeries('Q8337')).resolves.toEqual(expected);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('tells an unknown series from a failing source', async () => {
    await expect(setup(() => sparql()).provider.listSeries('Q1')).resolves.toBeNull();
    const down = setup(() => new Response('busy', { status: 500 }));
    await expect(down.provider.listSeries('Q1')).rejects.toThrow();
    await expect(down.provider.listSeries('Q1} . ?x')).resolves.toBeNull();
    expect(down.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives the years, photo and summary of an author', async () => {
    const { provider } = setup((url) =>
      url.includes('wikidata')
        ? sparql(
            row({
              birth: value('1896-09-24T00:00:00Z'),
              death: value('1940-12-21T00:00:00Z'),
              image: value('http://commons.wikimedia.org/wiki/Special:FilePath/F%20Scott%20F.jpg'),
              esTitle: value('F. Scott Fitzgerald'),
            }),
          )
        : summary(),
    );
    await expect(provider.findAuthor('OL27349A', 'es')).resolves.toMatchObject({
      birthYear: 1896,
      deathYear: 1940,
      photo: {
        url: 'https://commons.wikimedia.org/wiki/Special:FilePath/F_Scott_F.jpg?width=320',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:F_Scott_F.jpg',
      },
      summary: { text: 'Una novela de 1925.' },
    });
    await expect(provider.findAuthor('OL1W', 'es')).resolves.toBeNull();
  });

  it('gives the years of many works with one request', async () => {
    const dated = (ol: string, year: number) => ({
      ol: value(ol),
      date: value(`${year}-01-01T00:00:00Z`),
    });
    const { provider, fetchImpl } = setup(() => sparql(dated('OL1W', 1953), dated('OL1W', 1925)));
    await expect(provider.findWorkYears(['OL1W', 'OL2W', 'bad'])).resolves.toEqual(
      new Map([['OL1W', 1925]]),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(decodeURIComponent(String(fetchImpl.mock.calls[0]?.[0]))).not.toContain('bad');
  });

  it('gives nothing for authors and years when the source is down', async () => {
    const { provider } = setup(() => new Response('busy', { status: 500 }));
    await expect(provider.findAuthor('OL1A', 'en')).resolves.toBeNull();
    await expect(provider.findWorkYears(['OL1W'])).resolves.toEqual(new Map());
  });

  it('has no summary without an article in that language', async () => {
    const { provider, fetchImpl } = setup(found);
    expect((await provider.findWork('OL468431W', 'en'))?.summary).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('skips a disambiguation page', async () => {
    const { provider } = setup((url) =>
      url.includes('wikidata') ? found(url) : summary('disambiguation'),
    );
    expect((await provider.findWork('OL468431W', 'es'))?.summary).toBeNull();
  });

  it('caches hits and misses', async () => {
    const hit = setup(found);
    await hit.provider.findWork('OL468431W', 'es');
    await hit.provider.findWork('OL468431W', 'es');
    expect(hit.fetchImpl).toHaveBeenCalledTimes(2);

    const miss = setup(() => sparql());
    await expect(miss.provider.findWork('OL1W', 'es')).resolves.toBeNull();
    await miss.provider.findWork('OL1W', 'es');
    expect(miss.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives null when the source fails, and tries again the next time', async () => {
    const { provider, fetchImpl, logger } = setup(() => new Response('busy', { status: 429 }));
    await expect(provider.findWork('OL1W', 'es')).resolves.toBeNull();
    await provider.findWork('OL1W', 'es');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('never puts anything but a work key into the query', async () => {
    const { provider, fetchImpl } = setup(found);
    await expect(provider.findWork('OL1W" . ?x ?y ?z . "', 'es')).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
