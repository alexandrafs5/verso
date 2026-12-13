import { test, expect, signInViaUi } from '../fixtures';
import { mutate } from '../support/http';
import { addBook, WORKS } from '../support/library-api';

test.describe('Settings → Delete account (M12.2)', () => {
  test('typing the username deletes the account and everything on the profile', async ({
    page,
    user,
    browser,
  }) => {
    await addBook(page.request, WORKS.dracula, 'READ');
    await page.goto('/settings/delete');
    await expect(page.getByRole('link', { name: 'Export your library first' })).toBeVisible();
    const button = page.getByRole('button', { name: 'Delete my account' });
    await page.getByLabel(`Type ${user.username} to confirm`).fill(user.username.slice(0, -1));
    await expect(button).toBeDisabled();
    await page.getByLabel(`Type ${user.username} to confirm`).fill(user.username);
    await button.click();

    await expect(page).toHaveURL(/\/$/);
    expect((await page.request.get('/api/v1/me')).status()).toBe(401);

    const anonymous = await (await browser.newContext()).newPage();
    expect((await anonymous.request.get(`/api/v1/users/${user.username}`)).status()).toBe(404);
    await signInViaUi(anonymous, user);
    await expect(anonymous.getByRole('alert')).toBeVisible();
    await anonymous.context().close();
  });

  test('a failed deletion says so and keeps the account', async ({ page, user }) => {
    await page.goto('/settings/delete');
    await page.route('**/api/v1/me', (route) =>
      route.request().method() === 'DELETE'
        ? route.fulfill({ status: 500, json: { type: 'about:blank', title: 'x', status: 500 } })
        : route.continue(),
    );
    await page.getByLabel(`Type ${user.username} to confirm`).fill(user.username);
    await page.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page.getByText('We could not delete your account. Try again.')).toBeVisible();
    expect((await page.request.get('/api/v1/me')).status()).toBe(200);
  });

  test('API: a visitor is 401 and another username is refused', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    void user;
    const anonymous = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL as string },
    });
    expect((await anonymous.delete('/api/v1/me', { data: { username: 'x' } })).status()).toBe(401);
    await anonymous.dispose();

    const refused = await page.request.delete('/api/v1/me', {
      data: { username: 'somebody_else' },
      headers: { Origin: baseURL as string },
    });
    expect(refused.status()).toBe(400);
    expect(((await refused.json()) as { code: string }).code).toBe('USERNAME_MISMATCH');
    await mutate(page.request, 'PATCH', '/api/v1/me', { bio: 'still here' });
  });
});

test.describe('Settings → Delete account in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the section is translated', async ({ page, user }) => {
    await page.goto('/settings/delete');
    await expect(page.getByRole('heading', { level: 2, name: 'Eliminar cuenta' })).toBeVisible();
    await expect(page.getByLabel(`Escribe ${user.username} para confirmar`)).toBeVisible();
  });
});
