import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { otherReader } from '../support/readers';

const me = async (page: Page) =>
  (await (await page.request.get('/api/v1/me')).json()) as {
    name: string;
    username: string;
    bio: string | null;
    image: string | null;
  };

/** A 1x1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('Settings → Profile (M12.2)', () => {
  test('/settings opens it with the stored values', async ({ page, user }) => {
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/settings\/profile$/);
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(user.name);
    await expect(page.getByLabel('Username', { exact: true })).toHaveValue(user.username);
  });

  test('saved name, username and bio show on the profile page', async ({ page, user }) => {
    const renamed = `r${user.username}`.slice(0, 20);
    await page.goto('/settings/profile');
    await page.getByLabel('Name', { exact: true }).fill('Renamed Reader');
    await page.getByLabel('Username', { exact: true }).fill(renamed);
    await page.getByLabel('Bio').fill('I read at night.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Profile updated')).toBeVisible();

    await page.goto(`/u/${renamed}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Renamed Reader' })).toBeVisible();
    await expect(page.getByText('I read at night.')).toBeVisible();
  });

  test('a taken username shows an error and changes nothing', async ({ page, user, browser }) => {
    const other = await otherReader(browser, 'taken');
    await page.goto('/settings/profile');
    await page.getByLabel('Username', { exact: true }).fill(other.user.username);
    await expect(page.locator('#profile-username-status')).not.toBeEmpty();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.locator('#profile-username-status')).toContainText(/taken/i);
    expect((await me(page)).username).toBe(user.username);
    await other.close();
  });

  // The e2e API has no file storage, so only the crop view and the failure can run here.
  test('a chosen photo can be cropped, and a failed upload keeps the old one', async ({
    page,
    user,
  }) => {
    void user;
    await page.goto('/settings/profile');
    await page
      .getByLabel('Photo file')
      .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByLabel('Zoom')).toBeVisible();
    await page.getByRole('button', { name: 'Save photo' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect((await me(page)).image).toBeNull();
  });

  test('"Edit profile" shows on the own profile only', async ({ page, user, browser }) => {
    await page.goto(`/u/${user.username}`);
    await page.getByRole('link', { name: 'Edit profile' }).click();
    await expect(page).toHaveURL(/\/settings\/profile$/);

    const other = await otherReader(browser, 'visitor');
    await page.goto(`/u/${other.user.username}`);
    await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);
    await other.close();

    const anonymous = await (await browser.newContext()).newPage();
    await anonymous.goto(`/u/${user.username}`);
    await expect(anonymous.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(anonymous.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);
    await anonymous.context().close();
  });

  test('a visitor on any settings page is sent to sign-in', async ({ page }) => {
    for (const section of ['profile', 'account', 'preferences', 'delete']) {
      await page.goto(`/settings/${section}`);
      await expect(page).toHaveURL(/\/sign-in/);
    }
  });

  test('a failed load offers a retry', async ({ page, user }) => {
    void user;
    let failing = true;
    await page.route('**/api/v1/me', (route) =>
      failing
        ? route.fulfill({ status: 500, json: { type: 'about:blank', title: 'x', status: 500 } })
        : route.continue(),
    );
    await page.goto('/settings/profile');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    failing = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
  });
});

test.describe('Settings → Profile in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the section is translated', async ({ page, user }) => {
    void user;
    await page.goto('/settings/profile');
    await expect(page.getByRole('heading', { level: 2, name: 'Perfil' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible();
  });
});
