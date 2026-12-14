import { describe, expect, it } from 'vitest';
import { libraryHref, parseLibraryParams } from './library-params';

const TAG_A = '0190f0f0-1234-7abc-8def-0123456789aa';
const TAG_B = '0190f0f0-1234-7abc-8def-0123456789bb';
const parse = (query: string) => parseLibraryParams(new URLSearchParams(query));
const defaults = { status: null, tags: [], sort: 'added' as const };

describe('parseLibraryParams', () => {
  it('reads the API values', () => {
    expect(parse(`status=READ&sort=title&tags=${TAG_B},${TAG_A}`)).toEqual({
      status: 'READ',
      sort: 'title',
      tags: [TAG_A, TAG_B],
    });
  });

  it('treats an invalid value as the default', () => {
    expect(parse('status=read&sort=year&tags=x,')).toEqual(defaults);
    expect(parse('')).toEqual(defaults);
  });

  it('drops repeated and malformed tag ids', () => {
    expect(parse(`tags=${TAG_A},nope,${TAG_A}`).tags).toEqual([TAG_A]);
  });
});

describe('libraryHref', () => {
  it('leaves the defaults out', () => {
    expect(libraryHref(defaults)).toBe('/library');
  });

  it('writes the other values', () => {
    const href = libraryHref({ status: 'READING', tags: [TAG_A], sort: 'finished' });
    expect(href).toBe(`/library?status=READING&tags=${TAG_A}&sort=finished`);
  });
});
