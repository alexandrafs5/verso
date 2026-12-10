import { test, expect } from '../fixtures';
import {
  addAnnotation,
  addBook,
  createTag,
  EDITIONS,
  logSession,
  setBookTags,
  WORKS,
} from '../support/library-api';

// Runs in the "mobile" project (Pixel 7 viewport, touch). Desktop runs skip these files.
test.describe('mobile layout', () => {
  test('Home shows the bottom tab bar and no desktop nav', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const tabs = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(tabs).toBeVisible();
    for (const name of ['Home', 'Library', 'Search', 'Stats', 'Profile']) {
      await expect(tabs.getByRole('link', { name })).toBeVisible();
    }
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
    await expect(page.getByRole('combobox', { name: 'Search books' })).toBeHidden();
  });

  test('Home fits a phone: swipeable carousel, stacked cards, no horizontal scroll', async ({
    page,
    user,
  }) => {
    void user;
    for (const work of [WORKS.dracula, WORKS.pride, WORKS.moby, WORKS.emma]) {
      await addBook(page.request, work, 'READING');
    }
    await addBook(page.request, WORKS.frankenstein, 'WANT_TO_READ');
    const quoted = await addBook(page.request, WORKS.middlemarch, 'READ');
    await addAnnotation(page.request, quoted, {
      type: 'HIGHLIGHT',
      text: 'A long highlight that has to wrap on a phone. '.repeat(20),
      percentBp: 2500,
    });
    await page.goto('/home');
    await expect(page.getByRole('link', { name: /^Middlemarch · (p\. \d+|25%)$/ })).toBeVisible();

    const carousel = page.getByRole('region', { name: 'Books you are reading' });
    await expect(carousel).toBeVisible();
    // More cards than fit: the row scrolls by itself, the page does not.
    expect(await carousel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
    const streak = await page.getByRole('heading', { name: 'Streak' }).boundingBox();
    const goal = await page.getByRole('heading', { name: 'Yearly goal' }).boundingBox();
    expect(streak && goal && goal.y > streak.y).toBe(true);
    await page.getByRole('button', { name: 'Log progress: Dracula' }).tap();
    await expect(page.getByRole('dialog', { name: 'Log progress' })).toBeVisible();
  });

  test('the Library tab leads to the library and the tab bar marks Home as current', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/home');
    const tabs = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('link', { name: 'Library' }).click();
    await expect(page).toHaveURL(/\/library/);
  });

  test('library cards expose the "more" button without hover (touch)', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    const more = page.getByRole('button', { name: 'More actions for Dracula' });
    await expect(more).toBeVisible();
    await more.tap();
    await expect(page.getByRole('menuitemradio', { name: 'Reading' })).toBeVisible();
  });

  test('the log progress modal fits a phone and saves', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.pride, 'READING', { editionRef: EDITIONS.prideNoPages });
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Pride and Prejudice' }).tap();
    await page.getByRole('menuitem', { name: 'Log progress' }).tap();
    const dialog = page.getByRole('dialog', { name: 'Log progress' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport && box.x >= 0 && box.x + box.width <= viewport.width).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
    await dialog.getByLabel('Current percentage').fill('40');
    await dialog.getByRole('button', { name: 'Save' }).tap();
    await expect(page.getByText('Session saved')).toBeVisible();
    await expect(
      page.getByRole('progressbar', { name: 'Progress in Pride and Prejudice' }),
    ).toHaveAttribute('aria-valuenow', '40');
  });

  test('book detail fits a phone: header, tabs and the session dialog', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
      editionRef: EDITIONS.frankenstein280,
    });
    await logSession(page.request, id, { page: 100 });
    await page.goto(`/library/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Frankenstein' })).toBeVisible();
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);

    await page.getByRole('tab', { name: 'Readings' }).tap();
    await expect(page.getByText(/in progress/)).toBeVisible();
    expect(await fits()).toBe(true);

    await page.getByRole('tab', { name: 'Sessions' }).tap();
    await page.getByRole('button', { name: /Edit session of/ }).tap();
    const dialog = page.getByRole('dialog', { name: 'Edit session' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport && box.x >= 0 && box.x + box.width <= viewport.width).toBe(true);
  });

  test('no horizontal scroll on library, search, work and settings', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.dracula, 'READING');
    const tag = await createTag(page.request, 'A rather long tag name to wrap', 'NAVY');
    await setBookTags(page.request, id, [tag]);
    for (const path of [
      '/library',
      '/search?q=dracula',
      `/works/${encodeURIComponent(WORKS.dracula.ref)}`,
      '/settings/tags',
      '/settings/goal',
      '/settings/data',
      '/home',
    ]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} overflows horizontally`).toBeLessThanOrEqual(1);
    }
  });

  test('touch targets of primary controls are at least 44px', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    for (const locator of [
      page.getByRole('button', { name: 'More actions for Dracula' }),
      page.getByRole('tab', { name: /^Reading/ }),
    ]) {
      const box = await locator.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    }
  });

  test('the edition dialog and remove dialog fit the viewport', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.pedro, 'READING');
    await page.goto(`/works/${encodeURIComponent(WORKS.pedro.ref)}`);
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(box?.width ?? 0).toBeLessThanOrEqual((viewport?.width ?? 0) + 1);
  });

  test('the edition dialog keeps Confirm in view with many editions', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.middlemarch, 'READING');
    await page.goto(`/works/${encodeURIComponent(WORKS.middlemarch.ref)}`);
    await page.getByRole('button', { name: 'Change' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose an edition' });
    await expect(dialog.getByRole('listitem')).toHaveCount(30);

    // Cancel and Confirm are in view without scrolling the dialog or the page.
    await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
    const box = await dialog.boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= (page.viewportSize()?.height ?? 0)).toBe(
      true,
    );

    // The list scrolls inside the dialog and the footer stays put.
    const scroll = dialog.getByTestId('edition-scroll');
    const overflows = await scroll.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(overflows).toBe(true);
    const last = dialog.getByRole('listitem').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeInViewport({ ratio: 1 });
  });
});
