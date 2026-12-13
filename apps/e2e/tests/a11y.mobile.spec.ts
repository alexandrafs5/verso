import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { horizontalOverflow, smallTargets } from '../support/layout';
import {
  addAnnotation,
  addBook,
  createManualBook,
  createTag,
  EDITIONS,
  logSession,
  publishReview,
  setBookTags,
  WORKS,
} from '../support/library-api';

// Runs in the "mobile" project (Pixel 7: a coarse pointer). The widths are set per test.

async function seed(page: Page, username: string) {
  const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
    editionRef: EDITIONS.frankenstein280,
  });
  await logSession(page.request, id, { page: 100 });
  await addAnnotation(page.request, id, {
    type: 'HIGHLIGHT',
    text: 'Beware; for I am fearless, and therefore powerful.',
    page: 10,
  });
  await setBookTags(page.request, id, [await createTag(page.request, 'Gothic', 'WINE')]);
  await publishReview(page.request, WORKS.dracula, { body: 'Worth it.', rating: 80 });
  await createManualBook(page.request, { title: 'A manual book' });
  return [
    '/',
    '/home',
    '/library',
    '/library?view=list',
    `/library/${id}`,
    `/library/${id}?tab=sessions`,
    `/library/${id}?tab=readings`,
    `/library/${id}?tab=review`,
    '/search?q=dracula',
    '/search?q=reader&tab=users',
    '/search',
    `/works/${encodeURIComponent(WORKS.dracula.ref)}`,
    `/works/${encodeURIComponent(WORKS.pride.ref)}`,
    '/stats',
    '/import',
    '/books/new',
    '/notifications',
    `/u/${username}`,
    `/u/${username}?tab=reviews`,
    '/settings/profile',
    '/settings/account',
    '/settings/preferences',
    '/settings/privacy',
    '/settings/tags',
    '/settings/goal',
    '/settings/data',
    '/settings/delete',
    '/no-such-page',
  ];
}

for (const width of [390, 768]) {
  test(`every control is at least 44px with a touch pointer at ${width}px`, async ({
    page,
    user,
  }) => {
    test.setTimeout(240_000);
    const paths = await seed(page, user.username);
    await page.setViewportSize({ width, height: 800 });
    const found: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      found.push(...(await smallTargets(page)).map((target) => `${path}: ${target}`));
    }
    expect(found).toEqual([]);
  });
}

test('no screen scrolls sideways at 320px', async ({ page, user }) => {
  test.setTimeout(240_000);
  const paths = await seed(page, user.username);
  await page.setViewportSize({ width: 320, height: 700 });
  const found: string[] = [];
  for (const path of [...paths, '/sign-in', '/sign-up', '/forgot-password']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await horizontalOverflow(page);
    if (overflow > 1) found.push(`${path}: ${overflow}px`);
  }
  expect(found).toEqual([]);
});

test('controls in menus, dialogs and pickers are at least 44px', async ({ page, user }) => {
  test.setTimeout(120_000);
  const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
    editionRef: EDITIONS.frankenstein280,
  });
  await logSession(page.request, id, { page: 100 });
  await createTag(page.request, 'Gothic', 'WINE');
  await addBook(page.request, WORKS.pedro, 'READING');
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

  await page.goto('/search?q=dracula');
  await expect(page.getByRole('link', { name: 'Dracula' }).first()).toBeVisible();
  await page.goto('/search');
  await check('recent searches');

  await page.goto('/notifications');
  // The dropdown exists from tablet width; phones open the page.
  await page.setViewportSize({ width: 768, height: 800 });
  await page.getByRole('button', { name: /^Notifications/ }).tap();
  await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
  await check('notifications dropdown');

  expect(found).toEqual([]);
});
