import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { mutate } from '../support/http';
import { addAnnotation, addBook, EDITIONS, logSession, WORKS } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

const OUTPUT = fileURLToPath(
  new URL('../../web/src/features/landing/screenshots/', import.meta.url),
);
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
/** Skips most of the cover, so the title, the actions and the progress fit the phone. */
const PHONE_OFFSET = 430;
const PHONE = { viewport: { width: 375, height: 780 }, deviceScaleFactor: 2 };

/**
 * Opens a page twice (the first visit compiles it in `next dev`) and saves the viewport,
 * scrolled down by `offset` pixels.
 */
async function shoot(page: Page, path: string, heading: string, file: string, offset = 0) {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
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

/** A fictional reader with a small library. */
async function seed(browser: Browser) {
  const context = await browser.newContext();
  const { request } = context;
  await createOnboardedUser(request, { ...newUser('shelf'), name: 'Elena Marsh' });

  const reading = await addBook(request, WORKS.pride, 'READING', { editionRef: EDITIONS.pride480 });
  await logSession(request, reading, { page: 212 });
  await addAnnotation(request, reading, {
    type: 'HIGHLIGHT',
    page: 189,
    text: 'Till this moment I never knew myself.',
  });
  for (const [work, rating] of [
    [WORKS.frankenstein, 90],
    [WORKS.emma, 80],
  ] as const) {
    const id = await addBook(request, work, 'READ');
    await mutate(request, 'PATCH', `/api/v1/library/${id}`, { rating });
  }
  await addBook(request, WORKS.dracula, 'READING');
  await addBook(request, WORKS.moby, 'WANT_TO_READ');
  await addBook(request, WORKS.middlemarch, 'WANT_TO_READ');

  const state = await context.storageState();
  await context.close();
  return { state, reading };
}

test('capture the landing screenshots', async ({ browser }) => {
  const { state, reading } = await seed(browser);

  for (const [language, locale, library] of [
    ['en', 'en-US', 'Library'],
    ['es', 'es-ES', 'Biblioteca'],
  ] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      const options = { storageState: state, locale, colorScheme: scheme, timezoneId: 'UTC' };

      const desktop = await browser.newContext({ ...options, ...DESKTOP });
      await shoot(
        await desktop.newPage(),
        '/library',
        library,
        `library-${language}-${scheme}.png`,
      );
      await desktop.close();

      const phone = await browser.newContext({ ...options, ...PHONE, isMobile: true });
      await shoot(
        await phone.newPage(),
        `/library/${reading}`,
        WORKS.pride.title,
        `book-${language}-${scheme}.png`,
        PHONE_OFFSET,
      );
      await phone.close();
    }
  }
});
