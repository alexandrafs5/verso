import { describe, expect, it } from 'vitest';
import { decodeUserSearchCursor, encodeUserSearchCursor, escapeLike } from './user-search-cursor';

describe('user search cursor', () => {
  it('round-trips an offset', () => {
    expect(decodeUserSearchCursor(encodeUserSearchCursor(24))).toBe(24);
  });

  it('rejects text that is not a cursor', () => {
    for (const bad of [
      'garbage',
      '',
      Buffer.from('null').toString('base64url'),
      Buffer.from('{"o":"3"}').toString('base64url'),
      Buffer.from('{"o":0}').toString('base64url'),
      Buffer.from('{"o":-4}').toString('base64url'),
      Buffer.from('{"o":1.5}').toString('base64url'),
      Buffer.from('{}').toString('base64url'),
    ]) {
      expect(decodeUserSearchCursor(bad)).toBeNull();
    }
  });
});

describe('escapeLike', () => {
  it('escapes the LIKE wildcards and the escape character', () => {
    expect(escapeLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
    expect(escapeLike('plain')).toBe('plain');
  });
});
