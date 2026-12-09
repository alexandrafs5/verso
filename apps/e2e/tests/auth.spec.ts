import { PASSWORD } from '../support/env';
import { test, expect, signInViaUi } from '../fixtures';
import { countEmails, linkFromEmail } from '../support/mailpit';
import { newUser, registerVerified } from '../support/users';

test.describe('sign up', () => {
  test('creates an account, shows the inbox screen and verifies from the email link', async ({
    page,
  }) => {
    const user = newUser();
    await page.goto('/sign-up');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
    await page.getByLabel('Name').fill(user.name);
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/verify-email/);
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    await expect(page.getByText(user.email)).toBeVisible();

    await page.goto(await linkFromEmail(user.email, 'verify-email'));
    await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
  });

  test('shows a validation message for every invalid field and does not submit', async ({
    page,
  }) => {
    await page.goto('/sign-up');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Enter your name.')).toBeVisible();
    await expect(page.getByText('Enter your email.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();

    await page.getByLabel('Name').fill('Ada');
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Use at least 8 characters.', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/sign-up/);
  });

  test('an email that already has an account gets the same neutral screen and keeps its password', async ({
    page,
  }) => {
    const user = newUser();
    await registerVerified(page.request, user);
    await page.goto('/sign-up');
    await page.getByLabel('Name').fill('Someone else');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill('Another-pass-123');
    await page.getByRole('button', { name: 'Create account' }).click();
    // No "email in use" message: the screen must not reveal that the account exists.
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    await signInViaUi(page, user);
    await expect(page).toHaveURL(/\/onboarding\/1/);
  });

  test('password field toggles visibility and shows strength', async ({ page }) => {
    await page.goto('/sign-up');
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('abc');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await password.fill('Correct-Horse-Battery-9!');
    await expect(page.getByText('Strong')).toBeVisible();
  });

  test('links between sign up and sign in', async ({ page }) => {
    await page.goto('/sign-up');
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    await page.getByRole('link', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/sign-up/);
  });
});

test.describe('verify email', () => {
  test('resend sends a second email', async ({ page }) => {
    const user = newUser();
    await page.goto('/sign-up');
    await page.getByLabel('Name').fill(user.name);
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/verify-email/);
    await linkFromEmail(user.email, 'verify-email');
    // The button counts down after sign up; it is clickable once the cooldown ends.
    await page.getByRole('button', { name: 'Resend email' }).click({ timeout: 90_000 });
    await expect(page.getByText('Verification email sent.')).toBeVisible();
    await expect.poll(() => countEmails(user.email)).toBe(2);
  });

  test('an invalid or used link shows the expired state', async ({ page }) => {
    await page.goto('/verify-email?error=INVALID_TOKEN');
    await expect(page.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
  });
});

test.describe('sign in', () => {
  test('wrong password shows an error and stays on the page', async ({ page }) => {
    const user = newUser();
    await registerVerified(page.request, user);
    await signInViaUi(page, { email: user.email, password: 'Wrong-password-1' });
    await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test('unknown email shows the same error', async ({ page }) => {
    await signInViaUi(page, { email: 'nobody@e2e.verso.local', password: PASSWORD });
    await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  });

  test('an unverified account cannot sign in', async ({ page }) => {
    const user = newUser();
    await page.goto('/sign-up');
    await page.getByLabel('Name').fill(user.name);
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/verify-email/);
    await signInViaUi(page, user);
    await expect(page).not.toHaveURL(/\/(home|onboarding)/);
  });

  test('validates empty fields', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Enter your email.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();
  });

  test('a verified new user lands in onboarding', async ({ page }) => {
    const user = newUser();
    await registerVerified(page.request, user);
    await signInViaUi(page, user);
    await expect(page).toHaveURL(/\/onboarding\/1/);
  });

  test('an onboarded user lands on Home, and sign out returns to sign in', async ({
    page,
    user,
  }) => {
    await page.context().clearCookies();
    await signInViaUi(page, user);
    await expect(page).toHaveURL(/\/home/);
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    await page.goto('/home');
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test('a signed-in user is redirected away from sign in', async ({ page, user }) => {
    void user;
    await page.goto('/sign-in');
    await expect(page).toHaveURL(/\/home/);
  });
});

test.describe('forgot and reset password', () => {
  test('full reset flow, then sign in with the new password', async ({ page }) => {
    const user = newUser();
    await registerVerified(page.request, user);
    await page.goto('/sign-in');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
    await page.getByLabel('Email').fill(user.email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

    await page.goto(await linkFromEmail(user.email, 'reset-password'));
    await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
    const next = 'Brand-new-pass-7';
    await page.getByLabel('New password').fill(next);
    await page.getByLabel('Confirm password').fill('different-pass-1');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Passwords do not match.')).toBeVisible();
    await page.getByLabel('Confirm password').fill(next);
    await page.getByRole('button', { name: 'Change password' }).click();

    await expect(page).toHaveURL(/\/sign-in/);
    await expect(
      page.getByText('Your password was changed. Sign in with the new one.'),
    ).toBeVisible();
    await signInViaUi(page, { email: user.email, password: next });
    await expect(page).toHaveURL(/\/onboarding\/1/);
  });

  test('an unknown email still shows the neutral confirmation', async ({ page }) => {
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill('ghost@e2e.verso.local');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(
      page.getByText('If an account exists, we sent a link to reset your password.'),
    ).toBeVisible();
  });

  test('reset page without a valid token shows the expired state', async ({ page }) => {
    await page.goto('/reset-password?token=bogus');
    await page.getByLabel('New password').fill('Brand-new-pass-7');
    await page.getByLabel('Confirm password').fill('Brand-new-pass-7');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
  });
});
