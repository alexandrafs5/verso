import { test, expect } from '../fixtures';
import { mutate } from '../support/http';
import { addBook, WORKS } from '../support/library-api';
import { followUser, setFavorites, workIdOf } from '../support/profile-api';
import { createOnboardedUser, newUser } from '../support/users';

test.describe('S11 profile on a phone (M8.3)', () => {
  test('fits without horizontal scroll and the favorites dialog takes the whole screen', async ({
    page,
    user,
  }) => {
    const ids = [];
    for (const work of [WORKS.frankenstein, WORKS.pride, WORKS.moby, WORKS.dracula]) {
      ids.push(await workIdOf(page.request, await addBook(page.request, work, 'READ')));
    }
    await setFavorites(page.request, ids);
    await mutate(page.request, 'PATCH', '/api/v1/me', { bio: 'A long bio. '.repeat(20) });

    await page.goto(`/u/${user.username}`);
    const favorites = page.getByRole('region', { name: 'Favorites' });
    await expect(favorites.getByRole('link')).toHaveCount(4);
    for (const tab of ['Library', 'Reviews', 'Highlights']) {
      await page.getByRole('tab', { name: tab }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );
    }

    await favorites.getByRole('button', { name: 'Change favorites' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose favorites' });
    await expect(dialog).toBeVisible();
    // The dialog zooms in: wait for it to settle before measuring.
    const viewport = page.viewportSize();
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box ? [Math.round(box.width), Math.round(box.height)] : null;
      })
      .toEqual([viewport?.width, viewport?.height]);
  });

  test('the followers modal takes the whole screen and does not scroll sideways', async ({
    page,
    user,
    browser,
  }) => {
    const context = await browser.newContext();
    const fan = newUser('fan');
    await createOnboardedUser(context.request, fan);
    await followUser(context.request, user.username);

    await page.goto(`/u/${user.username}`);
    await page.getByRole('button', { name: '1 follower' }).click();
    const dialog = page.getByRole('dialog', { name: 'Followers' });
    await expect(dialog.getByRole('button', { name: /^Remove/ })).toBeVisible();
    const viewport = page.viewportSize();
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box ? [Math.round(box.width), Math.round(box.height)] : null;
      })
      .toEqual([viewport?.width, viewport?.height]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport?.width ?? 0,
    );
    await context.close();
  });
});
