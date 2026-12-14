import { describe, expect, it } from 'vitest';
import { decodeAnnotationCursor, encodeAnnotationCursor } from './annotation-cursor.js';

const position = {
  percentBp: 4200,
  createdAt: new Date('2026-05-01T10:00:00.000Z'),
  id: '0198b0a0-0000-7000-8000-000000000001',
};

const raw = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('annotation cursor', () => {
  it('round-trips a position', () => {
    expect(decodeAnnotationCursor(encodeAnnotationCursor(position))).toEqual(position);
  });

  it('refuses anything it did not write', () => {
    const good = { p: 0, c: position.createdAt.toISOString(), i: position.id };
    for (const bad of [
      'not-a-cursor',
      raw(null),
      raw({ ...good, p: -1 }),
      raw({ ...good, p: 10_001 }),
      raw({ ...good, p: 1.5 }),
      raw({ ...good, p: '1' }),
      raw({ ...good, c: '2026-05-01' }),
      raw({ ...good, i: 'x' }),
    ]) {
      expect(decodeAnnotationCursor(bad)).toBeNull();
    }
  });
});
