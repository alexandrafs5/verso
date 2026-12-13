import type { APIRequestContext } from '@playwright/test';
import { test, expect, signInViaUi } from '../fixtures';
import { mutate } from '../support/http';
import { countEmails, linkFromEmail } from '../support/mailpit';
import { newUser, signInApi } from '../support/users';

const email = async (request: APIRequestContext) =>
  ((await (await request.get('/api/v1/me')).json()) as { email: string }).email;

test.describe('Settings → Account (M12.2)', () => {
  test('the email changes only after both links', async ({ page, user }) => {
    const next = newUser('moved').email;
    await page.goto('/settings/account');
    await expect(page.getByText(`Current email: ${user.email}`)).toBeVisible();
    await page.getByLabel('New email').fill(next);
    await page.getByRole('button', { name: 'Change email' }).click();
    await expect(page.getByText(`Check ${user.email} to approve the change.`)).toBeVisible();

    await page.goto(await linkFromEmail(user.email, 'emailLink'));
    await expect(page.getByText(/^Link confirmed\./)).toBeVisible();
    expect(await email(page.request)).toBe(user.email);

    await page.goto(await linkFromEmail(next, 'emailLink'));
    await expect(page.getByText(`Current email: ${next}`)).toBeVisible();
    expect(await email(page.request)).toBe(next);
  });

  test('a bad email link says so', async ({ page, user }) => {
    void user;
    const callback = encodeURIComponent('/settings/account?emailLink=1');
    await page.goto(`/api/auth/verify-email?token=not-a-token&callbackURL=${callback}`);
    await expect(page.getByText(/^That link is invalid or has expired\./)).toBeVisible();
    await expect(page.getByText(/^Link confirmed\./)).toHaveCount(0);
  });

  test('a taken address answers the same and sends nothing', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    const other = newUser('owner');
    const api = await playwright.request.newContext({ baseURL });
    const { registerVerified } = await import('../support/users');
    await registerVerified(api, other);
    const before = await countEmails(user.email);

    await page.goto('/settings/account');
    await page.getByLabel('New email').fill(other.email);
    await page.getByRole('button', { name: 'Change email' }).click();
    await expect(page.getByText(`Check ${user.email} to approve the change.`)).toBeVisible();
    expect(await countEmails(user.email)).toBe(before);
    expect(await email(page.request)).toBe(user.email);
    await api.dispose();
  });

  test('a new password replaces the old one and ends other sessions', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    const elsewhere = await playwright.request.newContext({ baseURL });
    await signInApi(elsewhere, user);
    const next = 'Another-e2e-pass-2';

    await page.goto('/settings/account');
    await page.getByLabel('Current password').fill('not the password');
    await page.getByLabel('New password', { exact: true }).fill(next);
    await page.getByLabel('Confirm password').fill(next);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('That is not your current password')).toBeVisible();

    await page.getByLabel('Current password').fill(user.password);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Password changed')).toBeVisible();

    expect((await elsewhere.get('/api/v1/me')).status()).toBe(401);
    expect((await page.request.get('/api/v1/me')).status()).toBe(200);

    await mutate(page.request, 'POST', '/api/auth/sign-out', {});
    await signInViaUi(page, user);
    await expect(page.getByRole('alert')).toBeVisible();
    await signInViaUi(page, { email: user.email, password: next });
    await expect(page).toHaveURL(/\/home$/);
    await elsewhere.dispose();
  });

  test('offers to link Google, which this stack has not configured', async ({ page, user }) => {
    void user;
    await page.goto('/settings/account');
    await page.getByRole('button', { name: 'Link Google' }).click();
    await expect(page.getByText('Something went wrong. Try again.')).toBeVisible();
  });

  test('a failed load of the sign-in methods offers a retry', async ({ page, user }) => {
    void user;
    let failing = true;
    await page.route('**/api/auth/list-accounts', (route) =>
      failing ? route.fulfill({ status: 500, json: {} }) : route.continue(),
    );
    await page.goto('/settings/account');
    await expect(page.getByText('We couldn’t load your sign-in methods')).toBeVisible();
    failing = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();
  });

  test('a visitor cannot change an email', async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL as string },
    });
    const res = await anonymous.post('/api/auth/change-email', {
      data: { newEmail: newUser('anon').email },
    });
    expect(res.status()).toBe(401);
    await anonymous.dispose();
  });
});

test.describe('Settings → Account in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('the section is translated', async ({ page, user }) => {
    void user;
    await page.goto('/settings/account');
    await expect(page.getByRole('heading', { level: 2, name: 'Cuenta' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeVisible();
  });
});
