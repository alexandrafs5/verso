import { describe, expect, it } from 'vitest';
import { decodeHiddenCursor, encodeHiddenCursor } from './hidden-cursor.js';

const raw = (value: unknown) => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
const id = '01890a5d-ac96-774b-bcce-b302099a8057';
const a = '2026-12-08T10:00:00.123Z';

describe('hidden cursor', () => {
  it('round-trips a position', () => {
    const position = { addedAt: new Date(a), id };
    expect(decodeHiddenCursor(encodeHiddenCursor(position))).toEqual(position);
  });

  it.each([
    'garbage',
    raw(null),
    raw(5),
    raw({ o: 24 }),
    raw({ a }),
    raw({ i: id }),
    raw({ a, i: 'nope' }),
    raw({ a: 'yesterday', i: id }),
    raw({ a: '2026-12-08', i: id }),
  ])('rejects %j', (cursor) => {
    expect(decodeHiddenCursor(cursor)).toBeNull();
  });
});
