import { readFileSync } from 'node:fs';
import type { APIRequestContext, APIResponse } from '@playwright/test';
import { WEB_URL } from './env';
import { type Json, send } from './http';

/** A CSV from `apps/e2e/fixtures`. */
export const csvFixture = (name: string): Buffer =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url));

export type ImportShelf = {
  key: string;
  name: string;
  count: number;
  exclusive: boolean;
  target: { kind: 'STATUS'; status: string } | { kind: 'TAG' };
};
export type ImportJob = {
  id: string;
  status: string;
  totalRows: number;
  processedRows: number;
  importedCount: number;
  needsReviewCount: number;
  skippedCount: number;
  error: string | null;
  finishedAt: string | null;
  shelves: ImportShelf[];
};

/** Uploads a Goodreads CSV as the signed-in user and returns the raw response. */
export function uploadGoodreads(
  request: APIRequestContext,
  file?: Buffer,
  field = 'file',
): Promise<APIResponse> {
  return request.post('/api/v1/imports/goodreads', {
    headers: { origin: WEB_URL },
    ...(file
      ? { multipart: { [field]: { name: 'export.csv', mimeType: 'text/csv', buffer: file } } }
      : {}),
  });
}

/** Uploads a CSV that must be accepted and returns the job. */
export async function startImport(request: APIRequestContext, file: Buffer): Promise<ImportJob> {
  const res = await uploadGoodreads(request, file);
  if (res.status() !== 201) throw new Error(`Upload failed: ${res.status()} ${await res.text()}`);
  return (await res.json()) as ImportJob;
}

export const importMapping = (job: ImportJob): Record<string, ImportShelf['target']> =>
  Object.fromEntries(job.shelves.map((shelf) => [shelf.key, shelf.target]));

export const putImportMapping = (request: APIRequestContext, id: string, body: Json) =>
  send(request, 'PUT', `/api/v1/imports/${id}/mapping`, body);

/** Polls the job until it is `COMPLETED` or `FAILED`. The queue hands out one job every 10 s, so allow time. */
export async function waitForImport(
  request: APIRequestContext,
  id: string,
  timeoutMs = 60_000,
): Promise<ImportJob> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await request.get(`/api/v1/imports/${id}`);
    const job = (await res.json()) as ImportJob;
    if (job.status === 'COMPLETED' || job.status === 'FAILED') return job;
    if (Date.now() > deadline)
      throw new Error(`Import ${id} still ${job.status} after ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
