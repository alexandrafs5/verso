import { describe, expect, it } from 'vitest';
import { decodeFollowListCursor, encodeFollowListCursor } from './follow-list-cursor.js';

describe('follow list cursor', () => {
  it('round-trips a position with a non-UUID user id', () => {
    const position = { at: new Date('2026-12-11T10:00:00.000Z'), id: 'user_abc123' };
    expect(decodeFollowListCursor(encodeFollowListCursor(position))).toEqual(position);
  });

  it('refuses garbage, a bad date and an empty id', () => {
    const wrap = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    expect(decodeFollowListCursor('not a cursor')).toBeNull();
    expect(decodeFollowListCursor(wrap({ a: 'yesterday', i: 'u1' }))).toBeNull();
    expect(decodeFollowListCursor(wrap({ a: '2026-12-11T10:00:00.000Z', i: '' }))).toBeNull();
    expect(decodeFollowListCursor(wrap(null))).toBeNull();
  });
});
