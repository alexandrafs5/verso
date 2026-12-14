import { type ErrorCode, type Problem, problemSchema } from '@verso/shared';
import { z } from 'zod';
import { markWaking } from './waking-state';

export type { WakingState } from './waking-state';

export class ApiError extends Error {
  status: number;
  /** null when the body is not valid problem+json */
  code: ErrorCode | null;
  problem: Problem | null;

  constructor(
    message: string,
    options: { status: number; problem?: Problem | null; cause?: unknown },
  ) {
    super(message, { cause: options.cause });
    this.name = 'ApiError';
    this.status = options.status;
    this.problem = options.problem ?? null;
    this.code = this.problem?.code ?? null;
  }
}

export interface RequestOptions {
  signal?: AbortSignal;
  /** Sent as JSON, or as it is when it is a `FormData`. */
  body?: unknown;
}

export const WAKING_THRESHOLD_MS = 3_000;
export const RETRY_BUDGET_MS = 75_000;
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000];

function backoffDelay(retryIndex: number): number {
  return BACKOFF_MS[Math.min(retryIndex, BACKOFF_MS.length - 1)] as number;
}

function isRetryable(method: string, error: ApiError): boolean {
  // The app answered with its own 503 (storage is not configured, or Open Library failed): the API
  // is awake, so waiting will not help. The screen shows the error with a Retry action.
  if (error.code === 'STORAGE_UNAVAILABLE' || error.code === 'CATALOG_UNAVAILABLE') return false;
  if (method === 'GET') return [0, 502, 503, 504].includes(error.status);
  // Non-GET: only when the request surely never reached the app.
  return error.status === 502 || error.status === 503;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** Sends the request; a network failure or a non-2xx answer becomes an `ApiError`. */
async function send(method: string, path: string, opts: RequestOptions): Promise<Response> {
  const form = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        Accept: 'application/json, application/problem+json',
        ...(opts.body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}),
      },
      body: form
        ? (opts.body as FormData)
        : opts.body !== undefined
          ? JSON.stringify(opts.body)
          : undefined,
      signal: opts.signal,
    });
  } catch (cause) {
    if (opts.signal?.aborted) throw cause;
    throw new ApiError('Network error', { status: 0, cause });
  }

  if (!response.ok) {
    const body = await readJson(response);
    const parsed = problemSchema.safeParse(body);
    throw new ApiError(parsed.success ? parsed.data.title : `HTTP ${response.status}`, {
      status: response.status,
      problem: parsed.success ? parsed.data : null,
    });
  }
  return response;
}

async function attempt<T>(
  method: string,
  path: string,
  schema: z.ZodType<T>,
  opts: RequestOptions,
): Promise<T> {
  const response = await send(method, path, opts);
  const result = schema.safeParse(await readJson(response));
  if (!result.success) {
    throw new ApiError('Response does not match the expected schema', {
      status: response.status,
      cause: result.error,
    });
  }
  return result.data;
}

/** Retries while the API wakes up and shows the waking banner. */
async function withRetries<T>(
  method: string,
  signal: AbortSignal | undefined,
  run: () => Promise<T>,
): Promise<T> {
  const startedAt = Date.now();
  let release: (() => void) | null = null;
  const wake = () => {
    release ??= markWaking();
  };
  const wakingTimer = setTimeout(wake, WAKING_THRESHOLD_MS);

  try {
    for (let retryIndex = 0; ; retryIndex++) {
      try {
        return await run();
      } catch (error) {
        if (!(error instanceof ApiError) || !isRetryable(method, error)) throw error;
        const delay = backoffDelay(retryIndex);
        if (Date.now() - startedAt + delay > RETRY_BUDGET_MS) throw error;
        wake();
        await sleep(delay, signal);
      }
    }
  } finally {
    clearTimeout(wakingTimer);
    (release as (() => void) | null)?.();
  }
}

/** @internal Exported for tests; use `api` in app code. */
export function request<T>(
  method: string,
  path: string,
  schema: z.ZodType<T>,
  opts: RequestOptions = {},
): Promise<T> {
  return withRetries(method, opts.signal, () => attempt(method, path, schema, opts));
}

export interface DownloadedFile {
  blob: Blob;
  /** From `Content-Disposition`. */
  filename: string;
}

async function fileAttempt(path: string, opts: RequestOptions): Promise<DownloadedFile> {
  const response = await send('GET', path, opts);
  const filename = /filename="([^"]+)"/.exec(
    response.headers.get('Content-Disposition') ?? '',
  )?.[1];
  if (!filename) throw new ApiError('Response is not a file', { status: response.status });
  try {
    return { blob: await response.blob(), filename };
  } catch (cause) {
    throw new ApiError('Network error', { status: 0, cause });
  }
}

export const api = {
  /** For routes that answer a file to save. */
  download(path: string, opts: RequestOptions = {}): Promise<DownloadedFile> {
    return withRetries('GET', opts.signal, () => fileAttempt(path, opts));
  },
  get<T>(path: string, schema: z.ZodType<T>, opts?: RequestOptions): Promise<T> {
    return request('GET', path, schema, opts);
  },
  post<T>(path: string, schema: z.ZodType<T>, body?: unknown, opts?: RequestOptions): Promise<T> {
    return request('POST', path, schema, { ...opts, body });
  },
  patch<T>(path: string, schema: z.ZodType<T>, body: unknown, opts?: RequestOptions): Promise<T> {
    return request('PATCH', path, schema, { ...opts, body });
  },
  put<T>(path: string, schema: z.ZodType<T>, body: unknown, opts?: RequestOptions): Promise<T> {
    return request('PUT', path, schema, { ...opts, body });
  },
  /** For routes that answer 200 with a body. */
  deleteJson<T>(path: string, schema: z.ZodType<T>, opts?: RequestOptions): Promise<T> {
    return request('DELETE', path, schema, opts);
  },
  /** For routes that answer 204, so there is no body to check. */
  delete(path: string, opts?: RequestOptions): Promise<undefined> {
    return request('DELETE', path, z.undefined(), opts);
  },
};
