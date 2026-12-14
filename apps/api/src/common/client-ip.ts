/**
 * One trusted client address for the auth rate limiter (SPEC 66). On Render, x-forwarded-for holds
 * several addresses, so Better Auth ignores it and every user shares one counter.
 */
import { PROXY_SECRET_HEADER } from '@verso/shared';
import type { NextFunction, Request, Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

/** Set by this middleware only. A value sent by a caller is always dropped. */
export const CLIENT_IP_HEADER = 'x-verso-client-ip';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

const single = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' && !value.includes(',') ? value.trim() || undefined : undefined;

/**
 * x-vercel-forwarded-for counts only with the web proxy's secret: anyone who calls the API directly
 * can send that header. cf-connecting-ip is set by Cloudflare, in front of Render.
 * x-forwarded-for with one address covers local development and tests.
 */
export function resolveClientIp(
  headers: IncomingHttpHeaders,
  proxySecret: string | undefined,
): string | undefined {
  const sent = single(headers[PROXY_SECRET_HEADER]);
  if (proxySecret && sent && timingSafeEqual(digest(sent), digest(proxySecret))) {
    const forwarded = single(headers['x-vercel-forwarded-for']);
    if (forwarded) return forwarded;
  }
  return single(headers['cf-connecting-ip']) ?? single(headers['x-forwarded-for']);
}

export function clientIp(proxySecret: string | undefined) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const ip = resolveClientIp(req.headers, proxySecret);
    delete req.headers[PROXY_SECRET_HEADER];
    if (ip) req.headers[CLIENT_IP_HEADER] = ip;
    else delete req.headers[CLIENT_IP_HEADER];
    next();
  };
}
