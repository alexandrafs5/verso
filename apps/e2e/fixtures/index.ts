import { test as base, expect, type Page } from '@playwright/test';
import { createOnboardedUser, newUser, type TestUser } from '../support/users';

type Fixtures = {
  /** A fresh, verified, onboarded user already signed in on `page` (cookies on page.request too). */
  user: TestUser;
};

export const test = base.extend<Fixtures>({
  user: async ({ page }, use) => {
    const user = newUser();
    await createOnboardedUser(page.request, user);
    await use(user);
  },
});

export { expect };

/** Signs in through the real form. */
export async function signInViaUi(page: Page, user: Pick<TestUser, 'email' | 'password'>) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
