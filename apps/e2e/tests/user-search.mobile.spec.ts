import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { addBook, hideBook, WORKS } from '../support/library-api';
import { otherReader, uniqueLabel } from '../support/readers';

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('user search and privacy on a phone (M8.5)', () => {
  test('the Users tab and its rows fit without horizontal scroll', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const label = uniqueLabel();
    const a = await otherReader(browser, label);
    const b = await otherReader(browser, label);
    await page.goto(`/search?q=${label}_&tab=users`);
    await expect(page.getByRole('tab', { name: 'Users (2)' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Users' }).getByRole('link')).toHaveCount(2);
    expect(await noHorizontalScroll(page)).toBe(true);
    // The tabs keep a 44 px touch target.
    const box = await page.getByRole('tab', { name: 'Users (2)' }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await a.close();
    await b.close();
  });

  test('Settings → Privacy fits and the controls reach 44 px', async ({ page, user }) => {
    void user;
    await hideBook(page.request, await addBook(page.request, WORKS.emma, 'READ'));
    await page.goto('/settings/privacy');
    await expect(page.getByRole('button', { name: 'Show Emma on your profile' })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    const show = await page
      .getByRole('button', { name: 'Show Emma on your profile' })
      .boundingBox();
    expect(show?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
