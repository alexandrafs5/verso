import { afterEach, describe, expect, it, vi } from 'vitest';
import { COVER_MAX_BYTES, inlineCover } from './og-cover';

const image = (type: string, body: BodyInit = new Uint8Array([1, 2, 3])) =>
  new Response(body, { headers: { 'content-type': type } });

afterEach(() => vi.unstubAllGlobals());

describe('inlineCover', () => {
  it('turns an image into a data URI', async () => {
    vi.stubGlobal('fetch', async () => image('image/jpeg'));
    expect(await inlineCover('https://covers.test/a.jpg')).toBe('data:image/jpeg;base64,AQID');
  });

  it('gives null for no url, another scheme, a bad status, a format it cannot draw, and a big file', async () => {
    expect(await inlineCover(null)).toBeNull();
    expect(await inlineCover('data:image/png;base64,AA==')).toBeNull();
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    expect(await inlineCover('https://covers.test/a.jpg')).toBeNull();
    vi.stubGlobal('fetch', async () => image('image/webp'));
    expect(await inlineCover('https://covers.test/a.webp')).toBeNull();
    vi.stubGlobal('fetch', async () => image('image/png', new Uint8Array(COVER_MAX_BYTES + 1)));
    expect(await inlineCover('https://covers.test/a.png')).toBeNull();
  });

  it('gives null on a network error or a timeout', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new DOMException('t', 'TimeoutError')));
    expect(await inlineCover('https://covers.test/a.jpg')).toBeNull();
  });
});
