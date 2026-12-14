import { describe, expect, it } from 'vitest';
import { decodeSessionCursor, encodeSessionCursor } from './session-cursor.js';

const position = {
  localDate: '2026-12-08',
  createdAt: new Date('2026-12-08T10:00:00.123Z'),
  id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
};

describe('session cursor', () => {
  it('round-trips a position', () => {
    expect(decodeSessionCursor(encodeSessionCursor(position))).toEqual(position);
  });

  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

  it.each([
    ['not base64 json', 'zzz'],
    ['an array', encode([])],
    ['a missing field', encode({ d: '2026-12-08', i: position.id })],
    ['a bad id', encode({ d: '2026-12-08', c: position.createdAt.toISOString(), i: 'x' })],
    ['a bad date', encode({ d: 'tomorrow', c: position.createdAt.toISOString(), i: position.id })],
    ['a loose timestamp', encode({ d: '2026-12-08', c: '2026-12-08', i: position.id })],
  ])('refuses %s', (_name, cursor) => {
    expect(decodeSessionCursor(cursor)).toBeNull();
  });
});
