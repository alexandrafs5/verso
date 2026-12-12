import { expect, test } from '../fixtures';
import {
  csvFixture,
  importMapping,
  putImportMapping,
  startImport,
  uploadGoodreads,
  type ImportJob,
} from '../support/imports-api';
import { send } from '../support/http';
import { createOnboardedUser, newUser } from '../support/users';

// No screen yet (S15 is M11.4): the import endpoints are reached through page.request (SPEC 54).
const EXPORT = csvFixture('goodreads-export.csv');
const code = async (res: { json(): Promise<unknown> }) =>
  ((await res.json()) as { code: string }).code;

test.describe('Goodreads import endpoints (M11.2)', () => {
  test('uploads the 10-row export and lists its shelves with the default mapping', async ({
    page,
    user,
  }) => {
    void user;
    const job = await startImport(page.request, EXPORT);
    expect(job).toMatchObject({ status: 'AWAITING_MAPPING', totalRows: 10, skippedCount: 0 });
    const byKey = Object.fromEntries(job.shelves.map((shelf) => [shelf.key, shelf]));
    expect(byKey['read']?.target).toEqual({ kind: 'STATUS', status: 'READ' });
    expect(byKey['currently-reading']?.target).toEqual({ kind: 'STATUS', status: 'READING' });
    expect(byKey['to-read']?.target).toEqual({ kind: 'STATUS', status: 'WANT_TO_READ' });
    expect(byKey['dnf']?.target).toEqual({ kind: 'STATUS', status: 'ABANDONED' });
    expect(job.shelves.some((shelf) => shelf.target.kind === 'TAG')).toBe(true);
  });

  test('confirms a changed mapping, queues the job and reads it back', async ({ page, user }) => {
    void user;
    const job = await startImport(page.request, EXPORT);
    const tag = job.shelves.find((shelf) => shelf.target.kind === 'TAG')!;
    const mapping = { ...importMapping(job), [tag.key]: { kind: 'STATUS', status: 'READING' } };
    const put = await putImportMapping(page.request, job.id, { mapping });
    expect(put.status()).toBe(200);
    const queued = (await put.json()) as ImportJob;
    expect(queued.status).toBe('QUEUED');
    expect(queued.shelves.find((shelf) => shelf.key === tag.key)?.target).toEqual({
      kind: 'STATUS',
      status: 'READING',
    });

    const read = await page.request.get(`/api/v1/imports/${job.id}`);
    expect(await read.json()).toEqual(queued);

    const again = await putImportMapping(page.request, job.id, { mapping });
    expect(again.status()).toBe(409);
    expect(await code(again)).toBe('IMPORT_NOT_AWAITING_MAPPING');
  });

  test('refuses a mapping that does not match the detected shelves', async ({ page, user }) => {
    void user;
    const job = await startImport(page.request, EXPORT);
    const full = importMapping(job);
    const res = await putImportMapping(page.request, job.id, {
      mapping: { ...full, invented: { kind: 'TAG' } },
    });
    expect(res.status()).toBe(400);
    expect(await code(res)).toBe('IMPORT_MAPPING_INVALID');
    const read = (await (await page.request.get(`/api/v1/imports/${job.id}`)).json()) as ImportJob;
    expect(read.status).toBe('AWAITING_MAPPING');
  });

  test('keeps rows the parser rejects as skipped', async ({ page, user }) => {
    void user;
    const job = await startImport(page.request, csvFixture('goodreads-bad-rows.csv'));
    expect(job.skippedCount).toBe(2);
    expect(job.totalRows).toBeGreaterThan(0);
  });

  test('rejects a bad file and replaces an unconfirmed job on a new upload', async ({
    page,
    user,
  }) => {
    void user;
    const bad = await uploadGoodreads(page.request, Buffer.from('Title,Author\nA,B\n'));
    expect(bad.status()).toBe(400);
    expect(await code(bad)).toBe('IMPORT_FILE_INVALID');
    expect((await uploadGoodreads(page.request)).status()).toBe(400);

    const first = await startImport(page.request, EXPORT);
    const second = await startImport(page.request, EXPORT);
    expect(second.id).not.toBe(first.id);
    expect((await page.request.get(`/api/v1/imports/${first.id}`)).status()).toBe(404);
  });

  test('blocks a new upload while the job is queued', async ({ page, user }) => {
    void user;
    const job = await startImport(page.request, EXPORT);
    await putImportMapping(page.request, job.id, { mapping: importMapping(job) });
    const res = await uploadGoodreads(page.request, EXPORT);
    expect(res.status()).toBe(409);
    expect(await code(res)).toBe('IMPORT_IN_PROGRESS');
  });

  test('refuses an anonymous visitor and hides the job from another user', async ({
    page,
    user,
    playwright,
  }) => {
    void user;
    const job = await startImport(page.request, EXPORT);
    const other = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
    expect((await uploadGoodreads(other, EXPORT)).status()).toBe(401);
    expect((await other.get(`/api/v1/imports/${job.id}`)).status()).toBe(401);

    await createOnboardedUser(other, newUser('stranger'));
    const get = await other.get(`/api/v1/imports/${job.id}`);
    expect(get.status()).toBe(404);
    expect(await code(get)).toBe('IMPORT_NOT_FOUND');
    const put = await putImportMapping(other, job.id, { mapping: importMapping(job) });
    expect(put.status()).toBe(404);
    expect(
      (await send(other, 'PUT', `/api/v1/imports/nope/mapping`, { mapping: {} })).status(),
    ).toBe(400);
    await other.dispose();

    const mine = (await (await page.request.get(`/api/v1/imports/${job.id}`)).json()) as ImportJob;
    expect(mine.status).toBe('AWAITING_MAPPING');
  });
});
