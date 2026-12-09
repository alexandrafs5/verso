import { test, expect } from '../fixtures';
import { send } from '../support/http';
import { addBook, EDITIONS, libraryProgress, logSession, WORKS } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

type Session = {
  id: string;
  readingNumber: number;
  localDate: string;
  fromPage: number | null;
  toPage: number | null;
  pagesRead: number | null;
};
type Written = {
  session: Session;
  reading: {
    number: number;
    percentBp: number;
    currentPage: number | null;
    pageCount: number | null;
  };
  suggestFinish: boolean;
  streak: { current: number; longest: number; last7: { date: string; read: boolean }[] };
};

const isoDay = (offset = 0) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

test.describe('reading sessions API (M5.2, no screen yet)', () => {
  test('logging a session moves the progress bar of the library card and returns the streak', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });

    const first = (await logSession(page.request, id, { page: 140 })) as unknown as Written;
    expect(first.session).toMatchObject({
      fromPage: 0,
      toPage: 140,
      pagesRead: 140,
      readingNumber: 1,
    });
    expect(first.reading).toEqual({ number: 1, percentBp: 5000, currentPage: 140, pageCount: 280 });
    expect(first.suggestFinish).toBe(false);
    expect(first.streak.current).toBe(1);
    expect(first.streak.last7).toHaveLength(7);

    const second = (await logSession(page.request, id, { page: 168 })) as unknown as Written;
    expect(second.session).toMatchObject({ fromPage: 140, pagesRead: 28 });

    await page.goto('/library');
    await expect(
      page.getByRole('progressbar', { name: 'Progress in Frankenstein' }),
    ).toHaveAttribute('aria-valuenow', '60');
  });

  test('reaching the last page suggests finishing and leaves the book in Reading', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    const out = (await logSession(page.request, id, { page: 280 })) as unknown as Written;
    expect(out.suggestFinish).toBe(true);
    await page.goto('/library?status=READING');
    await expect(page.getByRole('progressbar', { name: 'Progress in Frankenstein' })).toBeVisible();
  });

  test('a percent log works on a book without a page count', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.pride, 'READING', {
      editionRef: EDITIONS.prideNoPages,
    });
    const out = (await logSession(page.request, id, { percentBp: 2500 })) as unknown as Written;
    expect(out.session).toMatchObject({ toPage: null, pagesRead: null });
    expect(out.reading).toMatchObject({ percentBp: 2500, currentPage: null, pageCount: null });
  });

  test('rejects what cannot be logged and writes nothing', async ({ page, user }) => {
    void user;
    const reading = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    const noPages = await addBook(page.request, WORKS.pride, 'READING', {
      editionRef: EDITIONS.prideNoPages,
    });
    const idle = await addBook(page.request, WORKS.dracula, 'WANT_TO_READ');
    const post = (id: string, body: object) =>
      send(page.request, 'POST', `/api/v1/library/${id}/sessions`, body);
    const code = async (res: Awaited<ReturnType<typeof post>>) =>
      ((await res.json()) as { code: string }).code;

    const notOpen = await post(idle, { page: 5 });
    expect([notOpen.status(), await code(notOpen)]).toEqual([409, 'NO_OPEN_READING']);
    const unknown = await post(noPages, { page: 5 });
    expect([unknown.status(), await code(unknown)]).toEqual([422, 'PAGE_COUNT_UNKNOWN']);
    const past = await post(reading, { page: 281 });
    expect([past.status(), await code(past)]).toEqual([422, 'PROGRESS_OUT_OF_RANGE']);
    const future = await post(reading, { page: 5, localDate: isoDay(2) });
    expect([future.status(), await code(future)]).toEqual([400, 'READING_DATE_IN_FUTURE']);
    const both = await post(reading, { page: 5, percentBp: 100 });
    expect([both.status(), await code(both)]).toEqual([400, 'VALIDATION_ERROR']);

    const list = await page.request.get(`/api/v1/library/${reading}/sessions`);
    expect(await list.json()).toEqual({ items: [], nextCursor: null });
    expect(await libraryProgress(page.request, reading)).toMatchObject({ percentBp: 0 });
  });

  test('lists, edits and deletes sessions and the progress follows', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    const first = (await logSession(page.request, id, {
      page: 70,
      localDate: isoDay(-1),
    })) as unknown as Written;
    const second = (await logSession(page.request, id, { page: 140 })) as unknown as Written;
    expect(second.streak.current).toBe(2);

    const list = (await (await page.request.get(`/api/v1/library/${id}/sessions`)).json()) as {
      items: Session[];
    };
    expect(list.items.map((item) => item.toPage)).toEqual([140, 70]);

    const edited = await send(page.request, 'PATCH', `/api/v1/sessions/${first.session.id}`, {
      page: 100,
    });
    expect(edited.status()).toBe(200);
    const after = (await (await page.request.get(`/api/v1/library/${id}/sessions`)).json()) as {
      items: Session[];
    };
    expect(after.items[0]).toMatchObject({ fromPage: 100, pagesRead: 40 });

    expect(
      (await send(page.request, 'DELETE', `/api/v1/sessions/${second.session.id}`)).status(),
    ).toBe(204);
    expect(await libraryProgress(page.request, id)).toMatchObject({
      currentPage: 100,
      percentBp: 3571,
    });
  });

  test('requires a signed-in user', async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({ baseURL });
    const book = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    const responses = await Promise.all([
      anonymous.get(`/api/v1/library/${book}/sessions`),
      send(anonymous, 'POST', `/api/v1/library/${book}/sessions`, { page: 1 }),
      send(anonymous, 'PATCH', `/api/v1/sessions/${book}`, { page: 1 }),
      send(anonymous, 'DELETE', `/api/v1/sessions/${book}`),
    ]);
    expect(responses.map((res) => res.status())).toEqual([401, 401, 401, 401]);
    await anonymous.dispose();
  });

  test("another user cannot read or change someone's sessions", async ({ page, user, browser }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    const owned = (await logSession(page.request, id, { page: 50 })) as unknown as Written;

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await createOnboardedUser(otherPage.request, newUser('intruder'));
    const statuses = [
      (await otherPage.request.get(`/api/v1/library/${id}/sessions`)).status(),
      (
        await send(otherPage.request, 'POST', `/api/v1/library/${id}/sessions`, { page: 5 })
      ).status(),
      (
        await send(otherPage.request, 'PATCH', `/api/v1/sessions/${owned.session.id}`, { page: 5 })
      ).status(),
      (await send(otherPage.request, 'DELETE', `/api/v1/sessions/${owned.session.id}`)).status(),
    ];
    await other.close();

    expect(statuses).toEqual([404, 404, 404, 404]);
    expect(await libraryProgress(page.request, id)).toMatchObject({ currentPage: 50 });
  });

  test('changing the edition converts the progress and keeps the past sessions', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 140 });

    const smaller = await send(page.request, 'PATCH', `/api/v1/library/${id}`, {
      editionRef: EDITIONS.frankenstein166,
    });
    expect(smaller.status()).toBe(200);
    expect(await libraryProgress(page.request, id)).toMatchObject({
      percentBp: 5000,
      currentPage: 83,
      pageCount: 166,
    });
    const list = (await (await page.request.get(`/api/v1/library/${id}/sessions`)).json()) as {
      items: Session[];
    };
    expect(list.items).toMatchObject([{ toPage: 140, pagesRead: 140 }]);

    const next = (await logSession(page.request, id, { page: 100 })) as unknown as Written;
    expect(next.session).toMatchObject({ fromPage: 83, pagesRead: 17 });

    await page.goto('/library');
    await expect(
      page.getByRole('progressbar', { name: 'Progress in Frankenstein' }),
    ).toHaveAttribute('aria-valuenow', '60.24');
  });

  test('changing to an edition without a page count keeps the percent', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.pride, 'READING', {
      editionRef: EDITIONS.pride480,
    });
    await logSession(page.request, id, { page: 240 });
    await send(page.request, 'PATCH', `/api/v1/library/${id}`, {
      editionRef: EDITIONS.prideNoPages,
    });
    expect(await libraryProgress(page.request, id)).toMatchObject({
      percentBp: 5000,
      currentPage: null,
      pageCount: null,
      unit: 'PERCENT',
    });
  });
});
