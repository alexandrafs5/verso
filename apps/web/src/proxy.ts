import { PROXY_SECRET_HEADER } from '@verso/shared';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Proves to the API that a request came through the web, so it can trust the client address that
 * Vercel adds (SPEC 66). Runs before the /api rewrite; the header never reaches the browser.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete(PROXY_SECRET_HEADER);
  const secret = process.env.PROXY_SECRET;
  if (secret) headers.set(PROXY_SECRET_HEADER, secret);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: '/api/:path*' };
