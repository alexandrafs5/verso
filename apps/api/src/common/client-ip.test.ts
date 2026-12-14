import { PROXY_SECRET_HEADER } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { resolveClientIp } from './client-ip.js';

const SECRET = 'proxy-secret-for-tests';

describe('resolveClientIp', () => {
  const viaWeb = {
    'x-forwarded-for': '203.0.113.7, 198.51.100.2, 10.0.0.1',
    'x-vercel-forwarded-for': '203.0.113.7',
    'cf-connecting-ip': '198.51.100.2',
    [PROXY_SECRET_HEADER]: SECRET,
  };

  it('takes the address Vercel saw when the secret matches', () => {
    expect(resolveClientIp(viaWeb, SECRET)).toBe('203.0.113.7');
  });

  it.each([
    ['a wrong secret', { ...viaWeb, [PROXY_SECRET_HEADER]: 'guess' }, SECRET],
    ['no secret sent', { ...viaWeb, [PROXY_SECRET_HEADER]: undefined }, SECRET],
    ['no secret configured', viaWeb, undefined],
  ])('takes the address Cloudflare saw with %s', (_name, headers, secret) => {
    expect(resolveClientIp(headers, secret)).toBe('198.51.100.2');
  });

  it('takes a single x-forwarded-for when there is no other address', () => {
    expect(resolveClientIp({ 'x-forwarded-for': '::1' }, undefined)).toBe('::1');
  });

  it('finds nothing in a list of addresses or in no headers', () => {
    expect(resolveClientIp({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }, SECRET)).toBeUndefined();
    expect(resolveClientIp({}, SECRET)).toBeUndefined();
  });
});
