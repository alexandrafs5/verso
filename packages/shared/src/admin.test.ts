import { describe, expect, it } from 'vitest';
import { adminManualBookListQuerySchema, adminMergeBodySchema } from './admin';

describe('adminManualBookListQuerySchema', () => {
  it('defaults to PENDING', () => {
    expect(adminManualBookListQuerySchema.parse({})).toEqual({ status: 'PENDING' });
  });

  it('accepts REJECTED and rejects any other status', () => {
    expect(adminManualBookListQuerySchema.parse({ status: 'REJECTED' }).status).toBe('REJECTED');
    expect(adminManualBookListQuerySchema.safeParse({ status: 'APPROVED' }).success).toBe(false);
    expect(adminManualBookListQuerySchema.safeParse({ status: 'MERGED' }).success).toBe(false);
  });
});

describe('adminMergeBodySchema', () => {
  it('needs a target work ref and takes an optional edition ref', () => {
    expect(adminMergeBodySchema.safeParse({}).success).toBe(false);
    expect(adminMergeBodySchema.safeParse({ targetWorkRef: '' }).success).toBe(false);
    expect(adminMergeBodySchema.parse({ targetWorkRef: 'ol:OL1W' })).toEqual({
      targetWorkRef: 'ol:OL1W',
    });
    expect(
      adminMergeBodySchema.parse({ targetWorkRef: 'ol:OL1W', targetEditionRef: 'ol:OL2M' }),
    ).toEqual({ targetWorkRef: 'ol:OL1W', targetEditionRef: 'ol:OL2M' });
  });
});
