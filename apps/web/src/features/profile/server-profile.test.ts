import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchServerProfile } from './server-profile';

const header = {
  username: 'ana',
  name: 'Ana',
  image: null,
  bio: null,
  profileVisibility: 'PUBLIC',
  followerCount: 0,
  followingCount: 0,
  booksReadThisYear: 0,
  relationship: 'NONE',
  canViewContent: true,
  favorites: [],
};

function stubFetch(impl: () => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchServerProfile', () => {
  it('returns the parsed header and sends no cookies', async () => {
    const fn = stubFetch(async () => Response.json(header));
    expect(await fetchServerProfile('ana')).toEqual({ status: 'ok', header });
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/users\/ana$/);
    expect(init.credentials).toBeUndefined();
    expect(new Headers(init.headers).has('cookie')).toBe(false);
  });

  it('encodes the username', async () => {
    const fn = stubFetch(async () => Response.json(header));
    await fetchServerProfile('a/b');
    expect((fn.mock.calls[0] as unknown as [string])[0]).toMatch(/users\/a%2Fb$/);
  });

  it('maps 404 to not-found', async () => {
    stubFetch(async () => new Response(null, { status: 404 }));
    expect(await fetchServerProfile('nobody')).toEqual({ status: 'not-found' });
  });

  it('maps 5xx, a network error and a timeout to unavailable', async () => {
    stubFetch(async () => new Response(null, { status: 503 }));
    expect(await fetchServerProfile('ana')).toEqual({ status: 'unavailable' });
    stubFetch(async () => Promise.reject(new TypeError('fetch failed')));
    expect(await fetchServerProfile('ana')).toEqual({ status: 'unavailable' });
    stubFetch(async () => Promise.reject(new DOMException('timeout', 'TimeoutError')));
    expect(await fetchServerProfile('ana')).toEqual({ status: 'unavailable' });
  });

  it('maps an invalid body to unavailable', async () => {
    stubFetch(async () => Response.json({ username: 'ana' }));
    expect(await fetchServerProfile('ana')).toEqual({ status: 'unavailable' });
  });
});
