import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { send } from '../support/http';
import { addBook, EDITIONS, putReview, WORKS, type Status } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

const addFrankenstein = (page: Page, status: Status = 'READ') =>
  addBook(page.request, WORKS.frankenstein, status, { editionRef: EDITIONS.frankenstein280 });

const tab = (page: Page) => page.getByRole('region', { name: 'Review', exact: true });
const textbox = (page: Page) => page.getByRole('textbox', { name: 'Your review' });
// The inputs are visually hidden inside their labels: click the label, as a reader does.
const pick = (page: Page, group: string, option: string) =>
  page.getByRole('group', { name: group }).getByText(option, { exact: true }).click();
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });

test.describe('S8 Review tab (M6.4)', () => {
  test('writes a private review, edits it and deletes it', async ({ page, user }) => {
    void user;
    const id = await addFrankenstein(page);
    await page.goto(`/library/${id}`);
    await page.getByRole('tab', { name: 'Review' }).click();
    await expect(page.getByRole('heading', { name: 'No review yet' })).toBeVisible();

    await page.getByRole('button', { name: 'Write a review' }).click();
    await expect(radio(page, 'Private')).toBeChecked();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Write your review.')).toBeVisible();
    await textbox(page).fill('First line.\nSecond line.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(tab(page).getByText('First line.')).toBeVisible();

    await page.reload();
    await expect(tab(page).getByText('Second line.')).toBeVisible();
    await expect(tab(page).getByRole('button', { name: 'Private' })).toBeVisible();

    await page.getByRole('button', { name: 'Edit' }).click();
    await textbox(page).fill('Rewritten.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(tab(page).getByText('Rewritten.')).toBeVisible();

    await page.getByRole('button', { name: 'Delete' }).click();
    await page
      .getByRole('dialog', { name: 'Delete review?' })
      .getByRole('button', { name: 'Delete' })
      .click();
    await expect(page.getByRole('heading', { name: 'No review yet' })).toBeVisible();
  });

  test('asks about spoilers before publishing, and the lock goes both ways', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addFrankenstein(page, 'ABANDONED');
    await putReview(page.request, id, {
      body: 'Not for me.',
      visibility: 'PRIVATE',
      containsSpoilers: null,
    });
    await page.goto(`/library/${id}?tab=review`);

    await tab(page).getByRole('button', { name: 'Private' }).click();
    await expect(radio(page, 'Public')).toBeChecked();
    await expect(radio(page, 'Yes')).not.toBeChecked();
    await expect(radio(page, 'No')).not.toBeChecked();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Answer this to publish your review.')).toBeVisible();
    await pick(page, 'Does this review contain spoilers?', 'Yes');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(tab(page).getByText('Contains spoilers')).toBeVisible();

    await tab(page).getByRole('button', { name: 'Public' }).click();
    await expect(tab(page).getByRole('button', { name: 'Private' })).toBeVisible();
    await page.reload();
    await expect(tab(page).getByRole('button', { name: 'Private' })).toBeVisible();
  });

  test('shows a load error with retry, and keeps the text when a save fails', async ({
    page,
    user,
  }) => {
    void user;
    const path = '**/api/v1/library/*/review';
    const fail = { status: 500, json: { type: 'about:blank', title: 'x', status: 500 } };
    const id = await addFrankenstein(page);
    await page.route(path, (route) => route.fulfill(fail));
    await page.goto(`/library/${id}?tab=review`);
    await expect(page.getByText('We could not load your review.')).toBeVisible();
    await page.unroute(path);
    await page.getByRole('button', { name: 'Try again' }).click();

    await page.getByRole('button', { name: 'Write a review' }).click();
    await page.route(path, (route) => route.fulfill(fail));
    await textbox(page).fill('Keep me.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(tab(page).getByRole('alert')).toContainText('We could not save.');
    await expect(textbox(page)).toHaveValue('Keep me.');
  });

  test('the finish dialog leads to the editor', async ({ page, user }) => {
    void user;
    const id = await addFrankenstein(page, 'READING');
    await page.goto(`/library/${id}`);
    await page.getByRole('button', { name: 'Log progress' }).first().click();
    const log = page.getByRole('dialog', { name: 'Log progress' });
    await log.getByLabel('Current page (of 280)').fill('280');
    await log.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Yes, I finished it' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Write a review' }).click();

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('tab', { name: 'Review' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(textbox(page)).toBeFocused();
    await textbox(page).fill('Done at last.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(tab(page).getByText('Done at last.')).toBeVisible();
  });

  test('an old request to write does not reopen the editor, and a draft outlives a tab switch', async ({
    page,
    user,
  }) => {
    void user;
    const id = await addFrankenstein(page);
    await putReview(page.request, id, {
      body: 'Kept.',
      visibility: 'PRIVATE',
      containsSpoilers: null,
    });
    await page.goto(`/library/${id}?tab=review&write=1`);
    await expect(page).toHaveURL(new RegExp(`\\?tab=review$`));
    await page.getByRole('button', { name: 'Delete' }).click();
    await page
      .getByRole('dialog', { name: 'Delete review?' })
      .getByRole('button', { name: 'Delete' })
      .click();
    await expect(page.getByRole('heading', { name: 'No review yet' })).toBeVisible();

    await page.getByRole('button', { name: 'Write a review' }).click();
    await textbox(page).fill('Half written');
    await page.getByRole('tab', { name: 'Sessions' }).click();
    await expect(textbox(page)).toBeHidden();
    await page.getByRole('tab', { name: 'Review' }).click();
    await expect(textbox(page)).toHaveValue('Half written');
  });

  test('refuses another reader and a visitor', async ({
    page,
    user,
    browser,
    playwright,
    baseURL,
  }) => {
    void user;
    const id = await addFrankenstein(page);
    const path = `/api/v1/library/${id}/review`;
    const body = { body: 'x', visibility: 'PRIVATE', containsSpoilers: null };
    const other = await browser.newContext();
    const stranger = (await other.newPage()).request;
    await createOnboardedUser(stranger, newUser('intruder'));
    const anonymous = await playwright.request.newContext({ baseURL });
    for (const [request, status] of [
      [stranger, 404],
      [anonymous, 401],
    ] as const) {
      expect((await request.get(path)).status()).toBe(status);
      expect((await send(request, 'PUT', path, body)).status()).toBe(status);
      expect((await send(request, 'DELETE', path)).status()).toBe(status);
    }
    await other.close();
    await anonymous.dispose();
  });
});

test.describe('S8 Review tab in Spanish (M6.4)', () => {
  test.use({ locale: 'es-ES' });

  test('shows the empty state and the form in Spanish', async ({ page, user }) => {
    void user;
    const id = await addFrankenstein(page);
    await page.goto(`/library/${id}?tab=review`);
    await expect(page.getByRole('heading', { name: 'Aún no hay reseña' })).toBeVisible();
    await page.getByRole('button', { name: 'Escribir reseña' }).click();
    await expect(page.getByRole('textbox', { name: 'Tu reseña' })).toBeVisible();
    await pick(page, 'Visibilidad', 'Pública');
    await expect(
      page.getByRole('group', { name: '¿Esta reseña contiene spoilers?' }),
    ).toBeVisible();
  });
});
