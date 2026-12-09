import { describe, expect, it } from 'vitest';
import { decodeLibraryCursor, encodeLibraryCursor } from './library-cursor.js';

const raw = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

describe('library cursor', () => {
  it('round-trips an offset', () => {
    expect(decodeLibraryCursor(encodeLibraryCursor(24))).toBe(24);
  });

  it.each([
    'garbage',
    raw(null),
    raw(5),
    raw({ p: 2 }),
    raw({ o: 0 }),
    raw({ o: -1 }),
    raw({ o: 1.5 }),
    raw({ o: '24' }),
    raw({ o: 1e300 }),
  ])('rejects %j', (cursor) => {
    expect(decodeLibraryCursor(cursor)).toBeNull();
  });
});
