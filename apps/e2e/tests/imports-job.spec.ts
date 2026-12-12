import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
  csvFixture,
  importMapping,
  putImportMapping,
  startImport,
  waitForImport,
} from '../support/imports-api';
import { bookReadings } from '../support/library-api';
import { notificationsOf } from '../support/notifications';
import { createOnboardedUser, newUser } from '../support/users';

// No screen yet (S15 is M11.4): the job is driven and read through page.request (SPEC 55).
// The API runs with IMPORT_ROW_INTERVAL_MS=0 and the fake Open Library, and pg-boss polls every 10 s.
const CATALOG = csvFixture('goodreads-fake-catalog.csv');

type LibraryItem = {
  userBookId: string;
  title: string;
  status: string;
  rating: number | null;
  finishedOn: string | null;
  tags: { name: string; color: string }[];
};

const library = async (request: APIRequestContext) => {
  const res = await request.get('/api/v1/library?limit=50');
  return ((await res.json()) as { items: LibraryItem[] }).items;
};

test.describe('Goodreads import job (M11.3)', () => {
  // pg-boss hands the worker one job every 10 s, and the other import tests queue jobs too.
  test.setTimeout(180_000);

  test('imports the books it finds, sends the doubtful ones to review and notifies', async ({
    page,
    user,
  }) => {
    void user;
    const started = await startImport(page.request, CATALOG);
    expect(started.totalRows).toBe(10);
    expect(
      (
        await putImportMapping(page.request, started.id, { mapping: importMapping(started) })
      ).status(),
    ).toBe(200);

    const done = await waitForImport(page.request, started.id, 170_000);
    expect(done).toMatchObject({
      status: 'COMPLETED',
      error: null,
      processedRows: 10,
      importedCount: 6,
      needsReviewCount: 3,
      skippedCount: 1,
    });
    expect(done.finishedAt).not.toBeNull();

    const books = await library(page.request);
    const byTitle = Object.fromEntries(books.map((book) => [book.title, book]));
    expect(Object.keys(byTitle).sort()).toEqual([
      'Dracula',
      'Emma',
      'Frankenstein',
      'Middlemarch',
      'Moby-Dick',
      'Pride and Prejudice',
    ]);
    expect(byTitle['Pride and Prejudice']).toMatchObject({
      status: 'READ',
      rating: 80,
      finishedOn: '2024-01-10',
    });
    expect(byTitle['Pride and Prejudice']?.tags.map((tag) => tag.name)).toEqual(['favorites']);
    expect(byTitle['Emma']).toMatchObject({ status: 'WANT_TO_READ', rating: null });
    expect(byTitle['Frankenstein']?.status).toBe('READING');
    expect(byTitle['Dracula']).toMatchObject({ status: 'ABANDONED', rating: 40 });
    expect(byTitle['Moby-Dick']).toMatchObject({
      status: 'READ',
      rating: 60,
      finishedOn: '2022-06-15',
    });
    expect(byTitle['Middlemarch']?.tags.map((tag) => tag.color)).toEqual(['SLATE']);

    // Read twice on Goodreads: two finished readings, only the latest dated.
    const readings = await bookReadings(page.request, byTitle['Pride and Prejudice']!.userBookId);
    expect(readings.map((r) => [r.number, r.state, r.finishedOn])).toEqual([
      [2, 'FINISHED', '2024-01-10'],
      [1, 'FINISHED', null],
    ]);
    const reviews = await page.request.get(
      `/api/v1/library/${byTitle['Pride and Prejudice']!.userBookId}/review`,
    );
    expect(
      ((await reviews.json()) as { review: { visibility: string; body: string } }).review,
    ).toMatchObject({
      visibility: 'PRIVATE',
      body: 'Still wonderful on the second read.',
    });

    const notes = await notificationsOf(page.request);
    const finished = notes.filter((note) => note.type === 'IMPORT_FINISHED');
    expect(finished).toHaveLength(1);
    expect(finished[0]).toMatchObject({ data: { importId: started.id } });

    // The job is over, so a new upload is accepted again.
    expect((await startImport(page.request, CATALOG)).status).toBe('AWAITING_MAPPING');
  });

  test('another user sees nothing of a queued import', async ({ page, user, playwright }) => {
    void user;
    const started = await startImport(page.request, CATALOG);
    await putImportMapping(page.request, started.id, { mapping: importMapping(started) });

    const other = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
    await createOnboardedUser(other, newUser('bystander'));
    expect(await library(other)).toEqual([]);
    expect((await other.get(`/api/v1/imports/${started.id}`)).status()).toBe(404);
    expect((await notificationsOf(other)).map((note) => note.type)).toEqual([]);
    await other.dispose();
  });
});
