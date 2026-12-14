import { test, expect } from '../fixtures';
import { mutate } from '../support/http';
import { insertNotifications } from '../support/notifications';
import { followUser } from '../support/profile-api';
import { otherReader } from '../support/readers';

test.describe('S12 notifications on a phone (M9.2)', () => {
  test('the bell opens the page, the rows fit and the buttons are 44px', async ({
    page,
    user,
    browser,
  }) => {
    await mutate(page.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });
    const fan = await otherReader(browser, 'fan');
    await followUser(fan.request, user.username);
    await insertNotifications(user.username, [
      { type: 'IMPORT_FINISHED', data: { importId: 'i1' }, ageSeconds: 10 },
    ]);

    await page.goto('/home');
    await page.getByRole('link', { name: 'Notifications, 2 unread' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
    for (const name of [
      `Accept the request of ${fan.user.name}`,
      `Decline the request of ${fan.user.name}`,
    ]) {
      const box = await page.getByRole('button', { name }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await fan.close();
  });

  test('shows the empty state on a phone', async ({ page, user }) => {
    void user;
    await page.goto('/notifications');
    await expect(page.getByText('You’re all caught up')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
  });
});
