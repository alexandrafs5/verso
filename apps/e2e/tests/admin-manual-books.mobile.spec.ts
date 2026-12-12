import { test, expect } from '../fixtures';
import { createAdminUser } from '../support/admin';
import { createManualBook } from '../support/library-api';
import { otherReader, uniqueLabel } from '../support/readers';

test.describe('admin queue on a phone (S16)', () => {
  test('the list and the review page fit without horizontal scroll', async ({ page, browser }) => {
    const label = uniqueLabel();
    const title = `A Rather Long Manual Title For A Narrow Phone ${label}`;
    const creator = await otherReader(browser, `ph${label}`);
    await createManualBook(creator.request, {
      title,
      authors: ['Someone With A Long Name'],
      description: 'A synopsis. '.repeat(40),
    });
    const noScroll = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );

    await createAdminUser(page.request);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Manual books', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: `Review “${title}”` })).toBeVisible();
    await noScroll();

    await page.getByRole('link', { name: `Review “${title}”` }).click();
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reject' })).toBeVisible();
    await noScroll();

    await page.getByRole('button', { name: 'Approve' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    await creator.close();
  });
});
