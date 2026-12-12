import { describe, expect, it } from 'vitest';
import { importIdParamSchema, importMappingBodySchema } from './imports';

describe('importMappingBodySchema', () => {
  it('accepts STATUS and TAG targets', () => {
    const body = {
      mapping: { read: { kind: 'STATUS', status: 'READ' }, fantasy: { kind: 'TAG' } },
    };
    expect(importMappingBodySchema.parse(body)).toEqual(body);
  });

  it('rejects a bad status, a TAG with a status, a missing mapping and extra keys', () => {
    const bad = (mapping: unknown) => importMappingBodySchema.safeParse({ mapping }).success;
    expect(bad({ read: { kind: 'STATUS', status: 'DONE' } })).toBe(false);
    expect(bad({ read: { kind: 'STATUS' } })).toBe(false);
    expect(bad({ read: { kind: 'TAG', status: 'READ' } })).toBe(false);
    expect(bad({ read: { kind: 'COLOR' } })).toBe(false);
    expect(importMappingBodySchema.safeParse({}).success).toBe(false);
    expect(importMappingBodySchema.safeParse({ mapping: {}, extra: 1 }).success).toBe(false);
  });
});

describe('importIdParamSchema', () => {
  it('needs a UUID', () => {
    expect(importIdParamSchema.safeParse('nope').success).toBe(false);
    expect(importIdParamSchema.safeParse('0190b1c2-3d4e-7f5a-8b6c-1d2e3f4a5b6c').success).toBe(true);
  });
});
