import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CronSecretGuard } from './cron-secret.guard.js';

const SECRET = 'a-long-enough-secret';

function contextWith(header: string | string[] | undefined): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers: { 'x-cron-secret': header } }) }),
  } as unknown as ExecutionContext;
}

describe('CronSecretGuard', () => {
  it('lets the right secret through', () => {
    expect(new CronSecretGuard(SECRET).canActivate(contextWith(SECRET))).toBe(true);
  });

  it('rejects a wrong secret', () => {
    expect(() => new CronSecretGuard(SECRET).canActivate(contextWith('wrong'))).toThrow();
  });

  it('rejects a secret of a different length without throwing a RangeError', () => {
    expect(() => new CronSecretGuard(SECRET).canActivate(contextWith(`${SECRET}x`))).toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it('rejects a missing header', () => {
    expect(() => new CronSecretGuard(SECRET).canActivate(contextWith(undefined))).toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it('rejects a repeated header', () => {
    expect(() => new CronSecretGuard(SECRET).canActivate(contextWith([SECRET, SECRET]))).toThrow();
  });

  it('rejects everything when no secret is configured, even an empty header', () => {
    const guard = new CronSecretGuard(undefined);
    expect(() => guard.canActivate(contextWith(''))).toThrow();
    expect(() => guard.canActivate(contextWith(undefined))).toThrow();
  });
});
