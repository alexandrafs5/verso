import { describe, expect, it } from 'vitest';
import { decodeProfileCursor, encodeProfileCursor } from './profile-cursor.js';

const position = {
  at: new Date('2026-03-01T10:20:30.400Z'),
  id: '0190f6c4-7b2a-7c3e-9d4f-123456789abc',
};
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('profile cursor', () => {
  it('round-trips a position', () => {
    expect(decodeProfileCursor(encodeProfileCursor(position))).toEqual(position);
  });

  it.each([
    'not-base64!',
    encode(null),
    encode({ a: position.at.toISOString(), i: 'nope' }),
    encode({ a: '2026-03-01', i: position.id }),
    encode({ i: position.id }),
  ])('refuses %s', (cursor) => {
    expect(decodeProfileCursor(cursor)).toBeNull();
  });
});
