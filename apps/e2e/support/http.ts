import type { APIRequestContext, APIResponse } from '@playwright/test';
import { WEB_URL } from './env';

/** The API refuses mutations without an allowed Origin, like a browser sends. */
const headers = { origin: WEB_URL };

export type Json = Record<string, unknown>;

export async function send(
  request: APIRequestContext,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<APIResponse> {
  return request.fetch(path, { method, headers, ...(data === undefined ? {} : { data }) });
}

/** Sends a mutation and returns the parsed body; throws with the response on a non-2xx status. */
export async function mutate(
  request: APIRequestContext,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<Json> {
  const res = await send(request, method, path, data);
  if (!res.ok()) throw new Error(`${method} ${path} failed: ${res.status()} ${await res.text()}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as Json) : {};
}
