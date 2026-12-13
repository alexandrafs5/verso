import { describe, expect, it } from 'vitest';
import {
  importIdParamSchema,
  importItemsQuerySchema,
  importMappingBodySchema,
  resolveImportItemBodySchema,
} from './imports';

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
    expect(importIdParamSchema.safeParse('0190b1c2-3d4e-7f5a-8b6c-1d2e3f4a5b6c').success).toBe(
      true,
    );
  });
});

describe('SPEC 56 schemas', () => {
  it('takes an optional tag color and only a known one', () => {
    const ok = (color: string) =>
      importMappingBodySchema.safeParse({ mapping: { a: { kind: 'TAG', color } } }).success;
    expect(ok('WINE')).toBe(true);
    expect(ok('PINK')).toBe(false);
  });

  it('reads the review list query', () => {
    expect(importItemsQuerySchema.parse({ status: 'NEEDS_REVIEW' }).limit).toBe(20);
    expect(importItemsQuerySchema.safeParse({ status: 'IMPORTED' }).success).toBe(false);
    expect(importItemsQuerySchema.safeParse({ status: 'NEEDS_REVIEW', limit: '51' }).success).toBe(
      false,
    );
    expect(importItemsQuerySchema.safeParse({ status: 'NEEDS_REVIEW', cursor: 'x' }).success).toBe(
      false,
    );
  });

  it('resolves by picking a work or keeping the row', () => {
    const ok = (body: unknown) => resolveImportItemBodySchema.safeParse(body).success;
    expect(ok({ action: 'PICK', workRef: 'ol:OL1W' })).toBe(true);
    expect(ok({ action: 'MANUAL' })).toBe(true);
    expect(ok({ action: 'PICK' })).toBe(false);
    expect(ok({ action: 'MANUAL', workRef: 'ol:OL1W' })).toBe(false);
  });
});
