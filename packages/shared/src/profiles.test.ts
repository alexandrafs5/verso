import { describe, expect, it } from 'vitest';
import { profileLibraryQuerySchema, profileListQuerySchema } from './profiles';

describe('profile queries', () => {
  it('defaults the page size and coerces the limit', () => {
    expect(profileListQuerySchema.parse({}).limit).toBe(24);
    expect(profileListQuerySchema.parse({ limit: '5' }).limit).toBe(5);
  });

  it('refuses a limit outside 1-60 and an unknown status', () => {
    expect(profileListQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(profileListQuerySchema.safeParse({ limit: '61' }).success).toBe(false);
    expect(profileLibraryQuerySchema.safeParse({ status: 'LOST' }).success).toBe(false);
  });
});
