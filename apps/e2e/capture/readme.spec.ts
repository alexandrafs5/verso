import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { mutate } from '../support/http';
import {
  addAnnotation,
  addBook,
  EDITIONS,
  logSession,
  putReview,
  setYearlyGoal,
  WORKS,
} from '../support/library-api';
import { setFavorites, workIdOf } from '../support/profile-api';
import { createOnboardedUser, newUser } from '../support/users';

const OUTPUT = fileURLToPath(new URL('../../../docs/screenshots/', import.meta.url));
/** A fictional work of the fake catalog, so no real cover art appears. */
const LIGHTHOUSE = { ref: 'ol:OL9000007W' };
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

/** The local date `days` before today. The capture contexts and the reader use UTC. */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Opens a page twice (the first visit compiles it in `next dev`) and saves the viewport,
 * scrolled down by `offset` pixels.
 */
async function shoot(page: Page, path: string, heading: string | RegExp, file: string, offset = 0) {
  const title = page.getByRole('heading', { name: heading, level: 1 });
  await page.goto(path);
  await expect(title).toBeVisible();
  await page.reload();
  await expect(title).toBeVisible();
  await page.waitForLoadState('networkidle');
  // Skeletons mark the loading state.
  await expect(page.locator('[aria-busy="true"], .animate-pulse')).toHaveCount(0);
  // The development indicator of Next.js is not part of the app.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  // The test wording of the fake catalog does not belong in the picture.
  await page.evaluate((top) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      node.textContent = (node.textContent ?? '')
        .replace('E2E Press', 'Verso Press')
        .replace('Synthetic description for end to end tests.', 'A novel of first impressions.');
    }
    window.scrollTo(0, top);
  }, offset);
  await page.screenshot({ path: `${OUTPUT}${file}`, animations: 'disabled' });
}

/** A fictional reader with a year of reading. */
async function seed(browser: Browser) {
  const context = await browser.newContext({ timezoneId: 'UTC' });
  const { request } = context;
  const username = `elenamarsh${randomInt(10, 100)}`;
  await createOnboardedUser(request, { ...newUser('shelf'), name: 'Elena Marsh', username });
  await mutate(request, 'PATCH', '/api/v1/me', {
    bio: 'Slow reader of long novels.',
    timezone: 'UTC',
  });
  await setYearlyGoal(request, new Date().getUTCFullYear(), 12);

  const favorites: string[] = [];
  for (const [work, rating, started, finished] of [
    [WORKS.frankenstein, 90, 320, 300],
    [WORKS.emma, 80, 250, 215],
    [WORKS.dracula, 85, 170, 140],
    [LIGHTHOUSE, 95, 90, 75],
    [WORKS.moby, 70, 60, 20],
  ] as const) {
    const id = await addBook(request, work, 'READ', {
      startedOn: daysAgo(started),
      finishedOn: daysAgo(finished),
    });
    await mutate(request, 'PATCH', `/api/v1/library/${id}`, { rating });
    if (rating >= 80) favorites.push(await workIdOf(request, id));
    if (work === LIGHTHOUSE) {
      await putReview(request, id, {
        body: 'Quiet and precise. I started it again as soon as I finished.',
        visibility: 'PUBLIC',
        containsSpoilers: false,
      });
    }
  }
  // A long novel read on and off, so the pages chart has several months.
  const long = await addBook(request, WORKS.middlemarch, 'READING', {
    editionRef: 'ol:OL9600001M',
  });
  for (const [days, page] of [
    [150, 40],
    [120, 95],
    [90, 130],
    [65, 195],
    [35, 240],
    [12, 270],
  ] as const) {
    await logSession(request, long, { page, localDate: daysAgo(days) });
  }

  const reading = await addBook(request, WORKS.pride, 'READING', { editionRef: EDITIONS.pride480 });
  for (const [days, page] of [
    [6, 40],
    [5, 72],
    [4, 105],
    [3, 131],
    [2, 160],
    [1, 189],
    [0, 212],
  ] as const) {
    await logSession(request, reading, { page, localDate: daysAgo(days) });
  }
  await addAnnotation(request, reading, {
    type: 'HIGHLIGHT',
    page: 189,
    text: 'Till this moment I never knew myself.',
  });

  await setFavorites(request, favorites);

  const state = await context.storageState();
  await context.close();
  return { state, reading, username };
}

test('capture the README screenshots', async ({ browser }) => {
  const { state, reading, username } = await seed(browser);
  const options = { storageState: state, locale: 'en-US', timezoneId: 'UTC', ...DESKTOP };

  const light = await browser.newContext({ ...options, colorScheme: 'light' });
  const page = await light.newPage();
  await shoot(page, '/home', /./, 'home.png');
  await shoot(page, '/library', 'Library', 'library.png');
  await shoot(page, `/library/${reading}`, WORKS.pride.title, 'book.png');
  // Scrolled so that the whole pages chart is in the picture.
  await shoot(page, '/stats', /./, 'stats.png', 230);
  await shoot(page, `/u/${username}`, 'Elena Marsh', 'profile.png');
  await light.close();

  const dark = await browser.newContext({ ...options, colorScheme: 'dark' });
  await shoot(await dark.newPage(), '/home', /./, 'home-dark.png');
  await dark.close();
});
