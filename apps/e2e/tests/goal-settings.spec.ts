import { test, expect } from '../fixtures';
import { addBook, homePayload, lifecycle, setYearlyGoal, WORKS } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

/** New users have the UTC time zone, so the UTC calendar is theirs. */
const year = new Date().getUTCFullYear();
const NUMBER = 'Books this year';

test.describe('Settings → Yearly goal (M5.6)', () => {
  test('is in the Settings navigation and /settings opens Profile', async ({ page, user }) => {
    void user;
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/settings\/profile$/);
    const nav = page.getByRole('navigation', { name: 'Settings sections' });
    await expect(nav.getByRole('link')).toHaveText([
      'Profile',
      'Account',
      'Preferences',
      'Privacy',
      'Tags',
      'Yearly goal',
      'Data',
      'Delete account',
    ]);
    await nav.getByRole('link', { name: 'Yearly goal' }).click();
    await expect(page).toHaveURL(/\/settings\/goal$/);
    await expect(page.getByRole('heading', { name: 'Yearly goal', level: 2 })).toBeVisible();
  });

  test('without a goal the field is empty and Save is disabled', async ({ page, user }) => {
    void user;
    await page.goto('/settings/goal');
    await expect(
      page.getByText(`Books you want to finish in ${year}. Abandoned books don’t count.`),
    ).toBeVisible();
    await expect(page.getByLabel(NUMBER)).toHaveValue('');
    await expect(page.getByText('Enter a number of books')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save goal' })).toBeDisabled();
  });

  test('sets a goal, persists it and Home shows it without a reload', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/home');
    await page.getByRole('link', { name: 'Set a yearly goal' }).click();
    await expect(page).toHaveURL(/\/settings\/goal$/);

    await page.getByLabel(NUMBER).fill('24');
    await expect(page.getByText(/^24 more to go/)).toBeVisible();
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(page.getByText('Goal updated')).toBeVisible();
    await expect(page.getByLabel(NUMBER)).toHaveValue('24');
    await expect(page.getByRole('button', { name: 'Save goal' })).toBeDisabled();

    await page.reload();
    await expect(page.getByLabel(NUMBER)).toHaveValue('24');

    // Client navigation keeps the cache: Home must show the new target.
    await page.getByRole('link', { name: 'Home' }).first().click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByText('of 24 books')).toBeVisible();
  });

  test('changes an existing goal with Enter', async ({ page, user }) => {
    void user;
    await setYearlyGoal(page.request, year, 10);
    await page.goto('/settings/goal');
    const field = page.getByLabel(NUMBER);
    await expect(field).toHaveValue('10');
    await field.fill('15');
    await field.press('Enter');
    await expect(page.getByText('Goal updated')).toBeVisible();
    const payload = await homePayload(page.request);
    expect(payload['goal']).toMatchObject({ year, target: 15 });
  });

  test('the hint follows the finished count', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.pride, 'READING');
    await lifecycle(page.request, id, 'finish');
    await page.goto('/settings/goal');
    const field = page.getByLabel(NUMBER);
    await field.fill('1');
    await expect(page.getByText('You’ve already read 1 book this year.')).toBeVisible();
    await field.fill('10');
    await expect(
      page.getByText(/^9 more to go · about one every (day|\d+ days) until December 31$/),
    ).toBeVisible();
  });

  for (const bad of ['0', '1000', '2.5', '-3']) {
    test(`rejects ${bad} and keeps Save disabled`, async ({ page, user }) => {
      void user;
      await page.goto('/settings/goal');
      await page.getByLabel(NUMBER).fill(bad);
      await expect(page.getByText('Enter a whole number from 1 to 999.')).toBeVisible();
      await expect(page.getByLabel(NUMBER)).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByRole('button', { name: 'Save goal' })).toBeDisabled();
    });
  }

  test('a failing save keeps the draft and shows an inline error', async ({ page, user }) => {
    void user;
    await page.route('**/api/v1/me/goals/*', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({
            status: 500,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              type: 'about:blank',
              title: 'Error',
              status: 500,
              code: 'INTERNAL',
            }),
          })
        : route.continue(),
    );
    await page.goto('/settings/goal');
    await page.getByLabel(NUMBER).fill('9');
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'We could not' })).toHaveText(
      'We could not save your goal. Try again.',
    );
    await expect(page.getByLabel(NUMBER)).toHaveValue('9');
  });

  test('a load error offers Retry', async ({ page, user }) => {
    void user;
    let fail = true;
    await page.route('**/api/v1/me/goals/*', (route) =>
      route.request().method() === 'GET' && fail
        ? route.fulfill({
            status: 500,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              type: 'about:blank',
              title: 'Error',
              status: 500,
              code: 'INTERNAL',
            }),
          })
        : route.continue(),
    );
    await page.goto('/settings/goal');
    await expect(page.getByText('We couldn’t load your goal')).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByLabel(NUMBER)).toBeVisible();
  });

  test('never shows the goal or readings of another reader', async ({ page, user, browser }) => {
    void user;
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await createOnboardedUser(otherPage.request, newUser('goalother'));
    await setYearlyGoal(otherPage.request, year, 40);
    const theirs = await addBook(otherPage.request, WORKS.moby, 'READING');
    await lifecycle(otherPage.request, theirs, 'finish');

    await page.goto('/settings/goal');
    await expect(page.getByLabel(NUMBER)).toHaveValue('');
    await expect(page.getByText('Enter a number of books')).toBeVisible();
    const status = await (await page.request.get(`/api/v1/me/goals/${year}`)).json();
    expect(status).toEqual({ year, targetBooks: null, finished: 0 });
    await other.close();
  });

  test('an anonymous visitor is sent to sign in', async ({ page }) => {
    await page.goto('/settings/goal');
    await expect(page).toHaveURL(/\/sign-in/);
  });
});

test.describe('Settings → Yearly goal in Spanish', () => {
  test.use({ locale: 'es-ES' });

  test('shows the Spanish copy and saves', async ({ page, user }) => {
    void user;
    await page.goto('/settings/goal');
    await expect(page.getByRole('heading', { name: 'Meta anual', level: 2 })).toBeVisible();
    await expect(
      page.getByText(`Libros que quieres terminar en ${year}. Los libros abandonados no cuentan.`),
    ).toBeVisible();
    await expect(page.getByText('Escribe un número de libros')).toBeVisible();
    await page.getByLabel('Libros este año').fill('12');
    await page.getByRole('button', { name: 'Guardar meta' }).click();
    await expect(page.getByText('Meta actualizada')).toBeVisible();
  });
});
