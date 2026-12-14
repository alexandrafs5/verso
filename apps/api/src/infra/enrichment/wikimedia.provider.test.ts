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
