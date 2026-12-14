import type { Page } from '@playwright/test';
import { mutate } from '../support/http';
import { test, expect, signInViaUi } from '../fixtures';
import { newUser, registerVerified, signInApi } from '../support/users';

async function freshOnboardingUser(page: Page) {
  const user = newUser('onb');
  await registerVerified(page.request, user);
  await signInApi(page.request, user);
  return user;
}

/**
 * Types over the suggested username. It arrives after the field renders, so filling an empty field
 * can race it and end up with both texts.
 */
async function fillUsername(page: Page, value: string) {
  const field = page.getByLabel('Username');
  await expect(field).not.toHaveValue('');
  await field.fill(value);
}

test.describe('onboarding', () => {
  test('walks all eight steps and lands on Home', async ({ page }) => {
    const user = await freshOnboardingUser(page);
    await page.goto('/home');
    await expect(page).toHaveURL(/\/onboarding\/1/);
    await expect(page.getByText('Step 1 of 8')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What should we call you?' })).toBeVisible();

    await fillUsername(page, user.username);
    await expect(page.getByText('This username is available.')).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'Add a profile photo' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();

    await expect(page.getByRole('heading', { name: 'Write a short bio' })).toBeVisible();
    await page.getByLabel('Bio').fill('I read mostly at night.');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(
      page.getByRole('heading', { name: 'How do you like to rate books?' }),
    ).toBeVisible();
    await page.getByRole('radio', { name: /^1 to 10 / }).check({ force: true });
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(
      page.getByRole('heading', { name: 'How do you track your progress?' }),
    ).toBeVisible();
    await page.getByRole('radio', { name: /Percentage/ }).check({ force: true });
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'Who can see your profile?' })).toBeVisible();
    await page.getByRole('radio', { name: /Private/ }).check({ force: true });
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'Set a yearly goal' })).toBeVisible();
    await page.getByLabel(/How many books do you want to read/).fill('24');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'Coming from Goodreads?' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();

    await expect(page).toHaveURL(/\/home/);
    // Settings persisted: the API reports what was chosen.
    const me = await (await page.request.get('/api/v1/me')).json();
    expect(me.username).toBe(user.username);
    expect(me.bio).toBe('I read mostly at night.');
    expect(me.settings.ratingStyle).toBe('DECIMAL_10');
    expect(me.settings.progressStyle).toBe('PERCENT');
    expect(me.settings.profileVisibility).toBe('PRIVATE');
    expect(me.onboardingCompletedAt).not.toBeNull();
  });

  test('the last step opens the Goodreads import', async ({ page }) => {
    await freshOnboardingUser(page);
    // Only the username is required, and it is what unlocks the last step.
    await mutate(page.request, 'PATCH', '/api/v1/me', { username: newUser('importer').username });
    await page.goto('/onboarding/8');
    await page.getByRole('button', { name: 'Import my library' }).click();

    await expect(page).toHaveURL(/\/import$/);
    await expect(page.getByRole('heading', { name: 'Bring your Goodreads library' })).toBeVisible();
    const me = await (await page.request.get('/api/v1/me')).json();
    expect(me.onboardingCompletedAt).not.toBeNull();
  });

  test('the username is required, validated and checked for availability', async ({
    page,
    browser,
  }) => {
    const taken = newUser('taken');
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const { createOnboardedUser } = await import('../support/users');
    await createOnboardedUser(otherPage.request, taken);
    await other.close();

    await freshOnboardingUser(page);
    await page.goto('/onboarding/1');
    const username = page.getByLabel('Username');
    // The suggested username (from the unique name) loads after the page and only fills an empty
    // field. Wait for it so it cannot land after the field is cleared below.
    await expect(username).not.toHaveValue('');
    await username.fill('');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Choose a username.')).toBeVisible();

    await username.fill('ab');
    await expect(page.getByText('Use at least 3 characters.')).toBeVisible();
    await username.fill('bad name!');
    await expect(page.getByText('Use only letters, numbers and underscores.')).toBeVisible();
    await username.fill(taken.username);
    await expect(page.getByText('This username is already taken.')).toBeVisible();
    await username.fill('admin');
    await expect(page.getByText('This username is reserved. Choose another.')).toBeVisible();
    await expect(page).toHaveURL(/\/onboarding\/1/);
  });

  test('later steps are unreachable without a username', async ({ page }) => {
    await freshOnboardingUser(page);
    await page.goto('/onboarding/4');
    await expect(page).toHaveURL(/\/onboarding\/1/);
  });

  test('Back returns to the previous step and the yearly goal validates', async ({ page }) => {
    const user = await freshOnboardingUser(page);
    await page.goto('/onboarding/1');
    await fillUsername(page, user.username);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('heading', { name: 'What should we call you?' })).toBeVisible();

    await page.goto('/onboarding/7');
    const goal = page.getByLabel(/How many books do you want to read/);
    await goal.fill('1000');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Enter a whole number from 1 to 999.')).toBeVisible();
  });

  test('an onboarded account is sent from onboarding to Home', async ({ page, user }) => {
    void user;
    await page.goto('/onboarding/2');
    await expect(page).toHaveURL(/\/home/);
  });

  test('onboarding survives a reload and resumes after sign in', async ({ page }) => {
    const user = await freshOnboardingUser(page);
    await page.goto('/onboarding/1');
    await fillUsername(page, user.username);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/onboarding\/2/);
    await page.context().clearCookies();
    await signInViaUi(page, user);
    await expect(page).toHaveURL(/\/onboarding\/2/);
  });
});
