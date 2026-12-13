import { describe, expect, it } from 'vitest';
import { unreferencedPaths } from './account-files.js';

const object = (path: string) => ({ path, url: `https://storage.test/public/${path}` });

describe('unreferencedPaths', () => {
  it('keeps the objects a row still points to', () => {
    const used = object('covers/u/used.webp');
    const free = object('covers/u/free.webp');
    expect(unreferencedPaths([used, free], [used.url])).toEqual([free.path]);
  });

  it('returns every path when nothing is used, and none for no objects', () => {
    expect(unreferencedPaths([object('covers/u/a.webp')], [])).toEqual(['covers/u/a.webp']);
    expect(unreferencedPaths([], ['x'])).toEqual([]);
  });
});
