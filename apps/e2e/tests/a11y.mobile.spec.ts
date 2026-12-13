import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { horizontalOverflow, smallTargets } from '../support/layout';
import { addBook, createTag, EDITIONS, logSession, WORKS } from '../support/library-api';
import { setFavorites, workIdOf } from '../support/profile-api';
import { openScreen, seedScreens, type Screens } from '../support/screens';

// Runs in the "mobile" project (Pixel 7: a coarse pointer). The widths are set per test.

/** Runs `measure` on every screen at `width` and collects what it reports. */
async function onEveryScreen(
  screens: Screens,
  page: Page,
  width: number,
  measure: (target: Page) => Promise<string[]>,
) {
  const found: string[] = [];
  const groups = [
    [page, screens.signedIn],
    [screens.visitorPage, screens.visitor],
    [screens.onboardingPage, screens.onboarding],
  ] as const;
  for (const [target, list] of groups) {
    await target.setViewportSize({ width, height: 800 });
    for (const [path] of list) {
      await openScreen(target, path);
      found.push(...(await measure(target)).map((line) => `${path}: ${line}`));
    }
  }
  return found;
}

for (const width of [390, 768]) {
  test(`every control is at least 44px with a touch pointer at ${width}px`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(420_000);
    const screens = await seedScreens(page, browser);
    expect(await onEveryScreen(screens, page, width, smallTargets)).toEqual([]);
    await screens.close();
  });
}

test('no screen scrolls sideways at 320px', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const screens = await seedScreens(page, browser);
  const overflow = async (target: typeof page) => {
    const pixels = await horizontalOverflow(target);
    return pixels > 1 ? [`${pixels}px`] : [];
  };
  expect(await onEveryScreen(screens, page, 320, overflow)).toEqual([]);
  await screens.close();
});

test('controls in menus, dialogs and pickers are at least 44px', async ({ page, user }) => {
  test.setTimeout(120_000);
  const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
    editionRef: EDITIONS.frankenstein280,
  });
  await logSession(page.request, id, { page: 100 });
  await createTag(page.request, 'Gothic', 'WINE');
  await addBook(page.request, WORKS.pedro, 'READING');
  await setFavorites(page.request, [await workIdOf(page.request, id)]);
  const found: string[] = [];
  const check = async (label: string) =>
    found.push(...(await smallTargets(page)).map((target) => `${label}: ${target}`));

  await page.goto('/library');
  await page.getByRole('button', { name: 'More actions for Frankenstein' }).tap();
  await expect(page.getByRole('menu')).toBeVisible();
  await check('card menu');
  await page.getByRole('menuitem', { name: 'Log progress' }).tap();
  await expect(page.getByRole('dialog', { name: 'Log progress' })).toBeVisible();
  await check('log progress');

  await page.goto(`/library/${id}?tab=sessions`);
  await page.getByRole('button', { name: /Edit session of/ }).tap();
  await expect(page.getByRole('dialog', { name: 'Edit session' })).toBeVisible();
  await check('edit session');

  await page.goto(`/library/${id}`);
  await page.getByRole('button', { name: 'Add highlight' }).tap();
  await expect(page.getByRole('dialog', { name: 'Add highlight' })).toBeVisible();
  await check('add highlight');

  await page.goto(`/works/${encodeURIComponent(WORKS.pedro.ref)}`);
  await page.getByRole('button', { name: 'Change', exact: true }).tap();
  await expect(page.getByRole('dialog', { name: 'Choose an edition' })).toBeVisible();
  await check('edition selector');

  await page.goto(`/u/${user.username}`);
  await page
    .getByRole('button', { name: /^Choose favorites/ })
    .first()
    .tap();
  await expect(page.getByRole('dialog', { name: 'Choose favorites' })).toBeVisible();
  await check('favorites');

  await page.goto('/settings/tags');
  await page.getByRole('button', { name: 'Change color of Gothic' }).tap();
  await expect(page.getByRole('radiogroup', { name: 'Color of Gothic' })).toBeVisible();
  await check('tag colors');

  await page.goto('/search');
  await page.getByRole('searchbox').fill('dracula');
  await page.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(/q=dracula/);
  await page.goto('/search');
  await expect(page.getByRole('button', { name: 'dracula', exact: true })).toBeVisible();
  await check('recent search chips');
  await page.setViewportSize({ width: 768, height: 800 });
  await page.getByRole('combobox', { name: 'Search books' }).tap();
  await expect(page.getByRole('listbox', { name: 'Recent searches' })).toBeVisible();
  await check('recent searches dropdown');

  await page.goto('/notifications');
  // The dropdown exists from tablet width; phones open the page.
  await page.setViewportSize({ width: 768, height: 800 });
  await page.getByRole('button', { name: /^Notifications/ }).tap();
  await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
  await check('notifications dropdown');

  await page.goto('/library');
  await page.getByRole('button', { name: 'More actions for Frankenstein' }).tap();
  await page.getByRole('menuitem', { name: 'Remove from library' }).tap();
  await check('remove dialog');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Remove|Archive/ })
    .first()
    .tap();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await check('undo toast');

  expect(found).toEqual([]);
});
