import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { send } from '../support/http';
import { addAnnotation, addBook, bookDetail, EDITIONS, WORKS } from '../support/library-api';
import { createOnboardedUser, newUser } from '../support/users';

const HIDDEN = 'Hidden from your profile';

const add = (page: Page) =>
  addBook(page.request, WORKS.frankenstein, 'READING', { editionRef: EDITIONS.frankenstein280 });

const openMenu = (page: Page) =>
  page.getByRole('button', { name: 'More actions for Frankenstein' }).click();

test.describe('Book privacy (M6.3)', () => {
  test('hides a book from the detail and shows it again', async ({ page, user }) => {
    void user;
    const id = await add(page);
    await page.goto(`/library/${id}`);
    await openMenu(page);
    await page.getByRole('menuitem', { name: 'Hide from my profile' }).click();
    await expect(page.getByText(HIDDEN)).toBeVisible();

    await page.reload();
    await expect(page.getByText(HIDDEN)).toBeVisible();
    await page.goto('/library');
    await expect(page.getByText(HIDDEN)).toHaveCount(1);
    await page.getByRole('button', { name: 'List' }).click();
    await expect(page.getByText(HIDDEN)).toHaveCount(1);

    await page.goto(`/library/${id}`);
    await openMenu(page);
    await page.getByRole('menuitem', { name: 'Show on my profile' }).click();
    await expect(page.getByText(HIDDEN)).toHaveCount(0);
  });

  test('hides and shows from the library quick menu', async ({ page, user }) => {
    void user;
    await add(page);
    await page.goto('/library');
    await openMenu(page);
    await page.getByRole('menuitem', { name: 'Hide from profile' }).click();
    await expect(page.getByText(HIDDEN)).toHaveCount(1);

    await openMenu(page);
    await page.getByRole('menuitem', { name: 'Show on profile' }).click();
    await expect(page.getByText(HIDDEN)).toHaveCount(0);
  });

  test('the book value drives the locks that inherit', async ({ page, user }) => {
    void user;
    const id = await add(page);
    await addAnnotation(page.request, id, { type: 'HIGHLIGHT', text: 'Follows.', page: 10 });
    await addAnnotation(page.request, id, {
      type: 'HIGHLIGHT',
      text: 'Stays.',
      page: 20,
      visibility: 'PRIVATE',
    });
    await page.goto(`/library/${id}`);
    const follows = page.getByRole('button', { name: /highlight: p\. 10/ }).first();
    await expect(page.getByRole('button', { name: 'Private, highlight: p. 10' })).toBeVisible();

    await openMenu(page);
    await expect(page.getByRole('menuitemradio', { name: 'Inherit (Private)' })).toBeChecked();
    await page.getByRole('menuitemradio', { name: 'Public' }).click();
    await expect(page.getByRole('button', { name: 'Public, highlight: p. 10' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Private, highlight: p. 20' })).toBeVisible();
    await follows.hover();
    await expect(page.getByRole('tooltip')).toContainText('inherited from this book');

    await openMenu(page);
    await page.getByRole('menuitemradio', { name: 'Inherit (Private)' }).click();
    await expect(page.getByRole('button', { name: 'Private, highlight: p. 10' })).toBeVisible();
  });

  test('keeps the old value and says so when saving fails', async ({ page, user }) => {
    void user;
    const id = await add(page);
    await page.goto(`/library/${id}`);
    await page.route('**/api/v1/library/*', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{}' })
        : route.continue(),
    );
    await openMenu(page);
    await page.getByRole('menuitem', { name: 'Hide from my profile' }).click();
    await expect(page.getByText('We could not change the privacy of this book.')).toBeVisible();
    await expect(page.getByText(HIDDEN)).toHaveCount(0);
  });

  test('refuses another user and an anonymous request', async ({ page, user, playwright }) => {
    void user;
    const id = await add(page);
    const other = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
    const body = { hiddenFromProfile: true, annotationVisibility: 'PUBLIC' };
    expect((await send(other, 'PATCH', `/api/v1/library/${id}`, body)).status()).toBe(401);
    await createOnboardedUser(other, newUser('stranger'));
    expect((await send(other, 'PATCH', `/api/v1/library/${id}`, body)).status()).toBe(404);
    await other.dispose();
    expect(await bookDetail(page.request, id)).toMatchObject({
      hiddenFromProfile: false,
      annotationVisibility: 'INHERIT',
    });
  });
});

test.describe('Book privacy in Spanish (M6.3)', () => {
  test.use({ locale: 'es-ES' });

  test('the menu and the mark are translated', async ({ page, user }) => {
    void user;
    const id = await add(page);
    await page.goto(`/library/${id}`);
    await page.getByRole('button', { name: 'Más acciones para Frankenstein' }).click();
    await expect(page.getByRole('menuitemradio', { name: 'Heredar (Privado)' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Ocultar de mi perfil' }).click();
    await expect(page.getByText('Oculto en tu perfil')).toBeVisible();
  });
});
