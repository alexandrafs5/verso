import { describe, expect, it } from 'vitest';
import { securityHeaders } from './security-headers';

const header = (name: string, isDev = false) =>
  securityHeaders(isDev).find(({ key }) => key === name)?.value;

describe('securityHeaders', () => {
  it('allows eval in development only', () => {
    expect(header('Content-Security-Policy', true)).toContain("'unsafe-eval'");
    expect(header('Content-Security-Policy')).not.toContain("'unsafe-eval'");
  });

  it('allows the cover, photo and storage hosts and refuses framing', () => {
    const csp = header('Content-Security-Policy');
    for (const host of [
      'covers.openlibrary.org',
      '*.archive.org',
      '*.googleusercontent.com',
      'commons.wikimedia.org',
      'upload.wikimedia.org',
    ]) {
      expect(csp).toContain(`https://${host}`);
    }
    expect(csp).toContain("connect-src 'self' https://*.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
  });
});
