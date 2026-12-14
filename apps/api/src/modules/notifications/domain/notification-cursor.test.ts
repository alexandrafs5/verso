import { describe, expect, it } from 'vitest';
import { decodeNotificationCursor, encodeNotificationCursor } from './notification-cursor.js';

describe('notification cursor', () => {
  it('round-trips a position', () => {
    const position = {
      at: new Date('2026-12-11T10:00:00.000Z'),
      id: '0192f0aa-1111-7000-8000-000000000001',
    };
    expect(decodeNotificationCursor(encodeNotificationCursor(position))).toEqual(position);
  });

  it('refuses garbage, a bad date, an empty id and a long id', () => {
    const wrap = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    expect(decodeNotificationCursor('not a cursor')).toBeNull();
    expect(decodeNotificationCursor(wrap({ a: 'yesterday', i: 'n1' }))).toBeNull();
    expect(decodeNotificationCursor(wrap({ a: '2026-12-11T10:00:00.000Z', i: '' }))).toBeNull();
    expect(
      decodeNotificationCursor(wrap({ a: '2026-12-11T10:00:00.000Z', i: 'x'.repeat(65) })),
    ).toBeNull();
    expect(decodeNotificationCursor(wrap(null))).toBeNull();
  });
});
