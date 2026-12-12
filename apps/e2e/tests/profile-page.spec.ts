import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { answerRequest } from '../support/follows';
import { mutate } from '../support/http';
import {
  addAnnotation,
  addBook,
  addNote,
  createTag,
  EDITIONS,
  lifecycle,
  logSession,
  putReview,
  setBookTags,
  WORKS,
} from '../support/library-api';
import { profile, setFavorites, workIdOf } from '../support/profile-api';
import { createOnboardedUser, newUser, type TestUser } from '../support/users';

type Reader = { request: APIRequestContext; user: TestUser; close: () => Promise<void> };

/** Another signed-in reader, in a context of their own. */
async function otherReader(browser: Browser, label: string): Promise<Reader> {
  const context = await browser.newContext();
  const request = (await context.newPage()).request;
  const user = newUser(label);
  await createOnboardedUser(request, user);
  return { request, user, close: () => context.close() };
}

/** Frankenstein (read, rated, public review, public highlight with a note, pinned), Pride and Prejudice (reading), and a hidden book. */
async function fillProfile(request: APIRequestContext): Promise<{ frankenstein: string }> {
  const book = await addBook(request, WORKS.frankenstein, 'READING', {
    editionRef: EDITIONS.frankenstein280,
  });
  await logSession(request, book, { page: 140 });
  await lifecycle(request, book, 'finish');
  await mutate(request, 'PATCH', `/api/v1/library/${book}`, { rating: 90 });
  await addBook(request, WORKS.pride, 'READING', { editionRef: EDITIONS.pride480 });
  const hidden = await addBook(request, WORKS.dracula, 'READ');
  await mutate(request, 'PATCH', `/api/v1/library/${hidden}`, { hiddenFromProfile: true });
  await putReview(request, book, {
    body: 'A public review of Frankenstein.',
    visibility: 'PUBLIC',
    containsSpoilers: false,
  });
  const highlight = await addAnnotation(request, book, {
    type: 'HIGHLIGHT',
    page: 10,
    text: 'A public line.',
    visibility: 'PUBLIC',
  });
  await addNote(request, highlight, 'A public note.');
  await setFavorites(request, [await workIdOf(request, book)]);
  return { frankenstein: book };
}

const tabs = (page: Page) => page.getByRole('tablist', { name: 'Profile sections' });

test.describe('S11 profile of another reader (M8.3)', () => {
  test('shows the header, favorites and the three tabs, with the tab kept in the URL', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const owner = await otherReader(browser, 'owner');
    await fillProfile(owner.request);

    await page.goto(`/u/${owner.user.username}`);
    await expect(page.getByRole('heading', { level: 1, name: owner.user.name })).toBeVisible();
    await expect(page.getByText(`@${owner.user.username}`)).toBeVisible();
    await expect(page.getByText('0 followers')).toBeVisible();
    await expect(page.getByText('0 following')).toBeVisible();
    await expect(page.getByText('1 book read this year')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit profile' })).toHaveCount(0);

    const favorites = page.getByRole('region', { name: 'Favorites' });
    await expect(favorites.getByRole('link')).toHaveCount(1);
    await expect(favorites.getByRole('link', { name: /Frankenstein/ })).toBeVisible();
    await expect(favorites.getByRole('button')).toHaveCount(0);

    // Library: two shown books, none hidden.
    await expect(tabs(page).getByRole('tab', { name: 'Library' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(2);
    await expect(page.getByRole('link', { name: /Dracula/ })).toHaveCount(0);
    await page.getByRole('tab', { name: /^Read\s*1$/ }).click();
    await expect(page).toHaveURL(/status=READ/);
    await expect(page.getByRole('list', { name: 'Books' }).getByRole('listitem')).toHaveCount(1);
    await page.reload();
    await expect(page.getByRole('tab', { name: /^Read\s*1$/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await tabs(page).getByRole('tab', { name: 'Reviews' }).click();
    await expect(page).toHaveURL(/tab=reviews/);
    await expect(page.getByText('A public review of Frankenstein.')).toBeVisible();

    await tabs(page).getByRole('tab', { name: 'Highlights' }).click();
    await expect(page).toHaveURL(/tab=highlights/);
    await expect(page.getByText('A public line.')).toBeVisible();
    await expect(page.getByText('A public note.')).toBeVisible();

    await page.reload();
    await expect(tabs(page).getByRole('tab', { name: 'Highlights' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await owner.close();
  });

  test('keeps a spoiler review hidden until it is asked for', async ({ page, user, browser }) => {
    void user;
    const owner = await otherReader(browser, 'spoiler');
    const book = await addBook(owner.request, WORKS.frankenstein, 'READ');
    await putReview(owner.request, book, {
      body: 'The monster survives.',
      visibility: 'PUBLIC',
      containsSpoilers: true,
    });

    await page.goto(`/u/${owner.user.username}?tab=reviews`);
    await expect(page.getByText('This review contains spoilers')).toBeVisible();
    await expect(page.getByText('The monster survives.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show' }).click();
    await expect(page.getByText('The monster survives.')).toBeVisible();
    await owner.close();
  });

  test('shows the empty state of each tab', async ({ page, user, browser }) => {
    void user;
    const owner = await otherReader(browser, 'empty');

    await page.goto(`/u/${owner.user.username}`);
    await expect(page.getByRole('heading', { name: 'No books yet' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Favorites' })).toHaveCount(0);
    await tabs(page).getByRole('tab', { name: 'Reviews' }).click();
    await expect(page.getByRole('heading', { name: 'No reviews yet' })).toBeVisible();
    await tabs(page).getByRole('tab', { name: 'Highlights' }).click();
    await expect(page.getByRole('heading', { name: 'No highlights yet' })).toBeVisible();
    await owner.close();
  });

  test('follows and unfollows a public profile', async ({ page, user, browser }) => {
    void user;
    const owner = await otherReader(browser, 'public');

    await page.goto(`/u/${owner.user.username}`);
    await page.getByRole('button', { name: 'Follow', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Following', exact: true })).toBeVisible();
    await expect(page.getByText('1 follower', { exact: true })).toBeVisible();
    expect(await profile(page.request, owner.user.username)).toMatchObject({
      relationship: 'FOLLOWING',
      followerCount: 1,
    });

    await page.getByRole('button', { name: 'Following', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Unfollow' }).click();
    await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
    await expect(page.getByText('0 followers')).toBeVisible();
    expect(await profile(page.request, owner.user.username)).toMatchObject({
      relationship: 'NONE',
      followerCount: 0,
    });
    await owner.close();
  });

  test('a private profile shows a lock, takes a request, and opens after it is approved', async ({
    page,
    user,
    browser,
  }) => {
    const owner = await otherReader(browser, 'private');
    await fillProfile(owner.request);
    await mutate(owner.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });

    await page.goto(`/u/${owner.user.username}`);
    await expect(page.getByRole('heading', { name: 'This account is private' })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Favorites' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Request to follow' }).click();
    const requested = page.getByRole('button', { name: /^Requested/ });
    await expect(requested).toBeVisible();
    expect(await profile(page.request, owner.user.username)).toMatchObject({
      relationship: 'REQUESTED',
      followerCount: 0,
    });

    await requested.click();
    await expect(page.getByRole('button', { name: 'Request to follow' })).toBeVisible();
    await page.getByRole('button', { name: 'Request to follow' }).click();
    await expect(requested).toBeVisible();

    // The owner accepts the request.
    await answerRequest(owner.request, user.username, 'accept');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Following', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Reviews' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Favorites' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'This account is private' })).toHaveCount(0);

    // Unfollowing closes it again.
    await page.getByRole('button', { name: 'Following', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Unfollow' }).click();
    await expect(page.getByRole('heading', { name: 'This account is private' })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await owner.close();
  });

  test('the counts of a private profile without access are text, not buttons', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const owner = await otherReader(browser, 'counts');
    await mutate(owner.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });

    await page.goto(`/u/${owner.user.username}`);
    await expect(page.getByText('0 followers')).toBeVisible();
    await expect(page.getByRole('link', { name: /follower/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /follower|following/i })).toHaveCount(0);
    await owner.close();
  });

  test('says when the profile does not exist and when it cannot load', async ({ page, user }) => {
    void user;
    await page.goto('/u/nobody_here_x9');
    await expect(
      page.getByRole('heading', { name: 'We could not find this profile' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Go to Home' }).click();
    await expect(page).toHaveURL(/\/home/);

    await page.route(`**/api/v1/users/${user.username}`, (route) =>
      route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{}' }),
    );
    await page.goto(`/u/${user.username}`);
    await expect(
      page.getByRole('heading', { name: 'We could not load this profile' }),
    ).toBeVisible();
    await page.unroute(`**/api/v1/users/${user.username}`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { level: 1, name: user.name })).toBeVisible();
  });

  test('a failed follow keeps the button and shows a message', async ({ page, user, browser }) => {
    void user;
    const owner = await otherReader(browser, 'failing');
    await page.goto(`/u/${owner.user.username}`);
    await page.route('**/follow', (route) =>
      route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{}' }),
    );

    await page.getByRole('button', { name: 'Follow', exact: true }).click();

    await expect(page.getByText('We could not update the follow. Try again.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
    await owner.close();
  });
});

test.describe('S11 own profile and favorites (M8.3)', () => {
  test('opens from the avatar menu, with no follow button and no edit button', async ({
    page,
    user,
  }) => {
    await page.goto('/home');
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Profile' }).click();

    await expect(page).toHaveURL(new RegExp(`/u/${user.username}$`));
    await expect(page.getByRole('heading', { level: 1, name: user.name })).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Follow|Following|Requested)/ })).toHaveCount(
      0,
    );
    await expect(page.getByRole('button', { name: 'Edit profile' })).toHaveCount(0);
  });

  test('chooses, changes and clears the four favorites, and another reader sees them', async ({
    page,
    user,
    browser,
  }) => {
    await addBook(page.request, WORKS.frankenstein, 'READ');
    await addBook(page.request, WORKS.pride, 'READ');
    await addBook(page.request, WORKS.moby, 'READING');
    const hidden = await addBook(page.request, WORKS.dracula, 'READ');
    await mutate(page.request, 'PATCH', `/api/v1/library/${hidden}`, { hiddenFromProfile: true });
    const viewer = await otherReader(browser, 'viewer');

    await page.goto(`/u/${user.username}`);
    const favorites = page.getByRole('region', { name: 'Favorites' });
    await expect(favorites.getByRole('button')).toHaveCount(4);

    await favorites.getByRole('button', { name: 'Choose favorites (slot 1)' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose favorites' });
    await expect(dialog.getByRole('button', { name: /Dracula/ })).toHaveCount(0);
    await dialog.getByRole('button', { name: /^Moby-Dick/ }).click();
    await dialog.getByRole('button', { name: /^Frankenstein/ }).click();
    await expect(dialog.getByText('Selected (2 of 4)')).toBeVisible();
    await dialog.getByRole('button', { name: 'Save favorites' }).click();
    await expect(page.getByText('Favorites updated')).toBeVisible();
    await expect(dialog).toHaveCount(0);

    await expect(favorites.getByRole('link')).toHaveCount(2);
    await expect(favorites.getByRole('link').first()).toHaveAccessibleName(/Moby-Dick/);
    await expect(favorites.getByRole('button', { name: /^Choose favorites/ })).toHaveCount(2);
    await page.reload();
    await expect(favorites.getByRole('link')).toHaveCount(2);

    // Another reader sees the same two, and no way to change them.
    const seen = await profile(viewer.request, user.username);
    expect((seen['favorites'] as { title: string }[]).map((book) => book.title)).toEqual([
      'Moby-Dick',
      'Frankenstein',
    ]);

    await favorites.getByRole('button', { name: 'Change favorites' }).click();
    const again = page.getByRole('dialog', { name: 'Choose favorites' });
    await expect(again.getByRole('button', { name: /^Moby-Dick/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await again.getByRole('button', { name: 'Remove Moby-Dick' }).click();
    await again.getByRole('button', { name: 'Remove Frankenstein' }).click();
    await expect(again.getByText('No books selected')).toBeVisible();
    await again.getByRole('button', { name: 'Save favorites' }).click();
    await expect(favorites.getByRole('link')).toHaveCount(0);
    await expect(favorites.getByRole('button')).toHaveCount(4);
    await viewer.close();
  });

  test('stops at four picks and shows the empty library and a load error in the dialog', async ({
    page,
    user,
  }) => {
    await page.goto(`/u/${user.username}`);
    await page.getByRole('button', { name: 'Choose favorites (slot 1)' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose favorites' });
    await expect(dialog.getByText('Add books to your library to pick favorites')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    for (const work of [WORKS.frankenstein, WORKS.pride, WORKS.moby, WORKS.dracula, WORKS.emma]) {
      await addBook(page.request, work, 'READ');
    }
    await page.reload();
    await page.getByRole('button', { name: 'Choose favorites (slot 1)' }).click();
    for (const title of ['Dracula', 'Emma', 'Frankenstein', 'Moby-Dick']) {
      await dialog.getByRole('button', { name: new RegExp(`^${title}`) }).click();
    }
    await expect(dialog.getByText('Selected (4 of 4)')).toBeVisible();
    await expect(dialog.getByText('You picked 4 books. Remove one to pick another.')).toBeVisible();
    // The fifth pick is refused: the button stays focusable, so the click is forced.
    await dialog.getByRole('button', { name: /^Pride and Prejudice/ }).click({ force: true });
    await expect(dialog.getByText('Selected (4 of 4)')).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^Pride and Prejudice/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  test('fills the selection from a tag, then saves', async ({ page, user }) => {
    const tag = await createTag(page.request, 'favoritos');
    const empty = await createTag(page.request, 'vacia');
    void empty;
    const books = [WORKS.frankenstein, WORKS.pride, WORKS.moby];
    for (const work of books)
      await setBookTags(page.request, await addBook(page.request, work, 'READ'), [tag]);
    await addBook(page.request, WORKS.emma, 'READ');
    const hidden = await addBook(page.request, WORKS.dracula, 'READ');
    await setBookTags(page.request, hidden, [tag]);
    await mutate(page.request, 'PATCH', `/api/v1/library/${hidden}`, { hiddenFromProfile: true });

    await page.goto(`/u/${user.username}`);
    await page.getByRole('button', { name: 'Choose favorites (slot 1)' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose favorites' });

    await dialog.getByRole('combobox', { name: 'Fill from a tag' }).click();
    await page.getByRole('option', { name: 'vacia' }).click();
    await expect(dialog.getByText('No books with this tag can be pinned.')).toBeVisible();

    await dialog.getByRole('combobox', { name: 'Fill from a tag' }).click();
    await page.getByRole('option', { name: 'favoritos' }).click();
    await expect(dialog.getByText('Selected (3 of 4)')).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^Dracula/ })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Save favorites' }).click();

    const favorites = page.getByRole('region', { name: 'Favorites' });
    await expect(favorites.getByRole('link')).toHaveCount(3);
    expect(((await profile(page.request, user.username))['favorites'] as unknown[]).length).toBe(3);
  });

  test('lets the user choose among the books of a tag that has more than four', async ({
    page,
    user,
  }) => {
    const tag = await createTag(page.request, 'favoritos');
    const works = [WORKS.frankenstein, WORKS.pride, WORKS.moby, WORKS.dracula, WORKS.emma];
    for (const work of works) {
      await setBookTags(page.request, await addBook(page.request, work, 'READ'), [tag]);
    }
    await addBook(page.request, WORKS.pedro, 'READ');

    await page.goto(`/u/${user.username}`);
    await page.getByRole('button', { name: 'Choose favorites (slot 1)' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose favorites' });
    await dialog.getByRole('combobox', { name: 'Fill from a tag' }).click();
    await page.getByRole('option', { name: 'favoritos' }).click();

    await expect(dialog.getByText('Showing books tagged favoritos. Pick up to 4.')).toBeVisible();
    await expect(dialog.getByText('Selected (0 of 4)')).toBeVisible();
    await expect(
      dialog.getByRole('list', { name: 'Your library' }).getByRole('listitem'),
    ).toHaveCount(5);
    await expect(dialog.getByRole('button', { name: /^Pedro/ })).toHaveCount(0);
    await dialog.getByRole('button', { name: /^Emma/ }).click();
    await dialog.getByRole('button', { name: /^Dracula/ }).click();
    await expect(dialog.getByText('Selected (2 of 4)')).toBeVisible();

    await dialog.getByRole('button', { name: 'Show all books' }).click();
    await expect(dialog.getByRole('button', { name: /^Pedro/ })).toBeVisible();
    await expect(dialog.getByText('Selected (2 of 4)')).toBeVisible();
    await dialog.getByRole('button', { name: 'Save favorites' }).click();
    await expect(page.getByRole('region', { name: 'Favorites' }).getByRole('link')).toHaveCount(2);
  });

  test('keeps the picks and shows a message when saving fails', async ({ page, user }) => {
    await addBook(page.request, WORKS.frankenstein, 'READ');
    await page.goto(`/u/${user.username}`);
    await page.getByRole('button', { name: 'Choose favorites (slot 1)' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose favorites' });
    await dialog.getByRole('button', { name: /^Frankenstein/ }).click();
    await page.route('**/api/v1/me/favorites', (route) =>
      route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{}' }),
    );

    await dialog.getByRole('button', { name: 'Save favorites' }).click();

    await expect(dialog.getByText('We could not save your favorites. Try again.')).toBeVisible();
    await expect(dialog.getByText('Selected (1 of 4)')).toBeVisible();
  });

  test('a favorite leaves the profile when its book is hidden', async ({ page, user }) => {
    const book = await addBook(page.request, WORKS.frankenstein, 'READ');
    await setFavorites(page.request, [await workIdOf(page.request, book)]);
    await page.goto(`/u/${user.username}`);
    const favorites = page.getByRole('region', { name: 'Favorites' });
    await expect(favorites.getByRole('link')).toHaveCount(1);

    await mutate(page.request, 'PATCH', `/api/v1/library/${book}`, { hiddenFromProfile: true });
    await page.reload();

    await expect(favorites.getByRole('link')).toHaveCount(0);
  });
});

test.describe('S11 profile in Spanish (M8.3)', () => {
  test.use({ locale: 'es-ES' });

  test('shows the Spanish copy for the header, the tabs and the follow button', async ({
    page,
    user,
    browser,
  }) => {
    void user;
    const owner = await otherReader(browser, 'es');
    await fillProfile(owner.request);

    await page.goto(`/u/${owner.user.username}`);
    await expect(page.getByText('0 seguidores')).toBeVisible();
    await expect(page.getByText('0 seguidos')).toBeVisible();
    await expect(page.getByText('1 libro leído este año')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Favoritos' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Biblioteca' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Reseñas' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Subrayados' })).toBeVisible();

    await page.getByRole('button', { name: 'Seguir', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Siguiendo' })).toBeVisible();
    await page.getByRole('button', { name: 'Siguiendo' }).click();
    await expect(page.getByRole('menuitem', { name: 'Dejar de seguir' })).toBeVisible();
    await page.keyboard.press('Escape');

    await mutate(owner.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });
    await page.getByRole('button', { name: 'Siguiendo' }).click();
    await page.getByRole('menuitem', { name: 'Dejar de seguir' }).click();
    await expect(page.getByRole('heading', { name: 'Esta cuenta es privada' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Solicitar seguir' })).toBeVisible();
    await owner.close();
  });
});
