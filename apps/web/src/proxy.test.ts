// @vitest-environment node
import { PROXY_SECRET_HEADER } from '@verso/shared';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { proxy } from './proxy';

const forwarded = `x-middleware-request-${PROXY_SECRET_HEADER}`;

const call = () =>
  proxy(
    new NextRequest('https://verso.test/api/auth/sign-in/email', {
      headers: { [PROXY_SECRET_HEADER]: 'sent-by-the-caller' },
    }),
  );

describe('proxy', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('replaces the caller value with the configured secret', () => {
    vi.stubEnv('PROXY_SECRET', 'the-real-secret');
    expect(call().headers.get(forwarded)).toBe('the-real-secret');
  });

  it('drops the caller value when no secret is configured', () => {
    vi.stubEnv('PROXY_SECRET', '');
    expect(call().headers.get(forwarded)).toBeNull();
  });
});
