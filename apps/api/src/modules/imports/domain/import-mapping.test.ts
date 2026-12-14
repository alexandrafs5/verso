import { describe, expect, it } from 'vitest';
import { validateMapping } from './import-mapping.js';

const detected = [
  { key: 'read', name: 'read', count: 2, exclusive: true },
  { key: 'fantasy', name: 'Fantasy', count: 1, exclusive: false },
];

describe('validateMapping', () => {
  it('passes with exactly the detected keys', () => {
    expect(
      validateMapping(detected, {
        read: { kind: 'STATUS', status: 'READ' },
        fantasy: { kind: 'TAG' },
      }),
    ).toEqual({ ok: true });
  });

  it('reports a missing key', () => {
    expect(validateMapping(detected, { read: { kind: 'TAG' } })).toEqual({
      ok: false,
      missing: ['fantasy'],
      unknown: [],
    });
  });

  it('reports an unknown key, including inherited names', () => {
    const result = validateMapping(detected, {
      read: { kind: 'TAG' },
      fantasy: { kind: 'TAG' },
      extra: { kind: 'TAG' },
    });
    expect(result).toEqual({ ok: false, missing: [], unknown: ['extra'] });
    expect(validateMapping([{ ...detected[0]!, key: 'constructor' }], {})).toMatchObject({
      ok: false,
      missing: ['constructor'],
    });
  });
});
