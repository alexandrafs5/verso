import { test, expect } from '../fixtures';
import { scan } from '../support/a11y';
import { answerRequest } from '../support/follows';
import { mutate } from '../support/http';
import { csvFixture, startImport } from '../support/imports-api';
import { followUser } from '../support/profile-api';
import { fullTitle, openScreen, seedScreens } from '../support/screens';
import { createOnboardedUser, newUser } from '../support/users';
import {
  addAnnotation,
  addBook,
  addNote,
  createTag,
  EDITIONS,
  logSession,
  lifecycle,
  setBookTags,
  WORKS,
  archiveBook,
  putReview,
} from '../support/library-api';

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${scheme})`, () => {
    test.use({ colorScheme: scheme });

    test('landing page', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await scan(page);
    });

    test('auth screens', async ({ page }) => {
      for (const path of [
        '/sign-in',
        '/sign-up',
        '/forgot-password',
        '/reset-password',
        '/reset-password?token=abc',
        '/verify-email',
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await scan(page);
      }
    });

    test('import from Goodreads', async ({ page, user }) => {
      void user;
      await page.goto('/import');
      await expect(
        page.getByRole('heading', { name: 'Bring your Goodreads library' }),
      ).toBeVisible();
      await scan(page);

      await startImport(page.request, csvFixture('goodreads-fake-catalog.csv'));
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Map your shelves' })).toBeVisible();
      await scan(page);
    });

    test('author and series pages', async ({ page, user }) => {
      void user;
      await page.goto(`/works/${encodeURIComponent(WORKS.pride.ref)}`);
      await page.getByRole('link', { name: 'Part of Jane Austen Novels' }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Jane Austen Novels' }),
      ).toBeVisible();
      await expect(page).toHaveTitle('Jane Austen Novels · Verso');
      await expect(page.getByRole('listitem').first()).toBeVisible();
      await scan(page);

      await page.goto(`/works/${encodeURIComponent(WORKS.dracula.ref)}`);
      await page.getByRole('link', { name: 'Bram Stoker' }).first().click();
      await expect(page.getByRole('heading', { level: 1, name: 'Bram Stoker' })).toBeVisible();
      await scan(page);
    });

    test('onboarding steps', async ({ page }) => {
      const { newUser, registerVerified, signInApi } = await import('../support/users');
      const user = newUser('a11y');
      await registerVerified(page.request, user);
      await signInApi(page.request, user);
      await page.goto('/onboarding/1');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await scan(page);
    });

    test('home, search, work, library and settings', async ({ page, user }) => {
      void user;
      const id = await addBook(page.request, WORKS.dracula, 'READING');
      await addBook(page.request, WORKS.pride, 'READ');
      const archived = await addBook(page.request, WORKS.moby, 'READ');
      const tag = await createTag(page.request, 'Gothic', 'WINE');
      await setBookTags(page.request, id, [tag]);
      await archiveBook(page.request, archived);
      await addAnnotation(page.request, id, {
        type: 'HIGHLIGHT',
        text: 'The blood is the life.',
        percentBp: 2500,
      });

      const pages: Array<[string, string]> = [
        ['/home', 'Currently reading'],
        ['/search?q=dracula', 'Books'],
        [`/works/${encodeURIComponent(WORKS.dracula.ref)}`, 'Dracula'],
        ['/library', 'Library'],
        ['/settings/profile', 'Profile'],
        ['/settings/account', 'Google'],
        ['/settings/preferences', 'Preferences'],
        ['/settings/delete', 'Delete account'],
        ['/settings/privacy', 'Privacy'],
        ['/settings/tags', 'Tags'],
        ['/settings/goal', 'Yearly goal'],
        ['/settings/data', 'Archived books'],
      ];
      for (const [path, heading] of pages) {
        await page.goto(path);
        await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
        await scan(page);
      }
    });

    test('manual book form and its success card', async ({ page, user }) => {
      void user;
      await page.goto('/books/new');
      await expect(page.getByRole('heading', { name: 'Add a book manually' })).toBeVisible();
      await scan(page);
      await page.getByRole('button', { name: 'Save book' }).click();
      await expect(page.getByText('Enter a title.')).toBeVisible();
      await scan(page);
      await page.getByRole('textbox', { name: 'Title' }).fill('Contrast Check');
      await page.getByRole('textbox', { name: 'Author 1' }).fill('Someone');
      await page.getByRole('button', { name: 'Save book' }).click();
      await expect(page.getByRole('heading', { name: 'Book saved' })).toBeVisible();
      await scan(page);
    });

    test('admin queue and the review page of a manual book', async ({ page, browser }) => {
      const { createAdminUser } = await import('../support/admin');
      const { createManualBook } = await import('../support/library-api');
      const { otherReader, uniqueLabel } = await import('../support/readers');
      const label = uniqueLabel();
      const title = `A11y queue ${label}`;
      const creator = await otherReader(browser, `aq${label}`);
      await createManualBook(creator.request, { title });
      await createAdminUser(page.request);

      await page.goto('/admin');
      await expect(page.getByRole('link', { name: `Review “${title}”` })).toBeVisible();
      await scan(page);
      await page.getByRole('link', { name: `Review “${title}”` }).click();
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await scan(page);
      await page.getByLabel('Search for a book').fill('Dracula');
      await expect(page.getByRole('radio', { name: /Dracula/ })).toBeVisible();
      await page.getByRole('radio', { name: /Dracula/ }).check();
      await scan(page);
      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await scan(page);
      await creator.close();
    });

    test('work page with public reviews, one behind the spoiler gate', async ({
      page,
      user,
      browser,
    }) => {
      void user;
      const { otherReader } = await import('../support/readers');
      const { publishReview } = await import('../support/library-api');
      const reader = await otherReader(browser, 'a11y_rev');
      const spoiler = await otherReader(browser, 'a11y_spo');
      await publishReview(reader.request, WORKS.frankenstein, {
        body: 'A long review for the contrast scan. '.repeat(30),
        rating: 80,
      });
      await publishReview(spoiler.request, WORKS.frankenstein, {
        body: 'The ending is a surprise.',
        spoilers: true,
      });

      await page.goto(`/works/${encodeURIComponent(WORKS.frankenstein.ref)}`);
      const section = page.getByRole('region', { name: 'Reviews' });
      await expect(section.getByRole('article').first()).toBeVisible();
      await scan(page);
      await section.getByRole('button', { name: 'Show' }).first().click();
      await scan(page);
      await reader.close();
      await spoiler.close();
    });

    test('user search: quick results and the Users tab, with a private user and hidden books', async ({
      page,
      user,
      browser,
    }) => {
      const context = await browser.newContext();
      const { newUser, createOnboardedUser } = await import('../support/users');
      const { mutate } = await import('../support/http');
      const { hideBook } = await import('../support/library-api');
      const other = newUser('a11y_find');
      await createOnboardedUser(context.request, other);
      await mutate(context.request, 'PATCH', '/api/v1/me/settings', {
        profileVisibility: 'PRIVATE',
      });
      await hideBook(page.request, await addBook(page.request, WORKS.emma, 'READ'));
      void user;

      await page.goto('/home');
      await page.getByRole('combobox', { name: 'Search books' }).fill(other.username);
      await expect(page.getByRole('group', { name: 'Users' })).toBeVisible();
      await scan(page);
      await page.keyboard.press('Escape');

      await page.goto(`/search?q=${other.username}&tab=users`);
      await expect(page.getByRole('tabpanel').getByRole('link', { name: /Private/ })).toBeVisible();
      await scan(page);
      await page.goto(`/search?q=zzqqxx&tab=users`);
      await expect(page.getByText('No users match ‘zzqqxx’')).toBeVisible();
      await scan(page);

      await page.goto('/settings/privacy');
      await expect(page.getByRole('button', { name: 'Show Emma on your profile' })).toBeVisible();
      await scan(page);
      await context.close();
    });

    test('profile: own, another reader, private, and the favorites dialog', async ({
      page,
      user,
      browser,
    }) => {
      const context = await browser.newContext();
      const { newUser, createOnboardedUser } = await import('../support/users');
      const { mutate } = await import('../support/http');
      const { setFavorites, workIdOf } = await import('../support/profile-api');
      const other = newUser('a11y_other');
      await createOnboardedUser(context.request, other);
      const shown = await addBook(context.request, WORKS.frankenstein, 'READ');
      await putReview(context.request, shown, {
        body: 'A public review.',
        visibility: 'PUBLIC',
        containsSpoilers: false,
      });
      await addAnnotation(context.request, shown, {
        type: 'HIGHLIGHT',
        page: 4,
        text: 'A public line.',
        visibility: 'PUBLIC',
      });
      await setFavorites(context.request, [await workIdOf(context.request, shown)]);
      const own = await addBook(page.request, WORKS.pride, 'READ');
      await setFavorites(page.request, [await workIdOf(page.request, own)]);

      for (const query of ['', '?tab=reviews', '?tab=highlights']) {
        await page.goto(`/u/${other.username}${query}`);
        await expect(page.getByRole('heading', { level: 1, name: other.name })).toBeVisible();
        await expect(page.getByRole('tabpanel').locator('img, article, ul').first()).toBeVisible();
        await scan(page);
      }

      await page.goto(`/u/${user.username}`);
      await expect(page.getByRole('heading', { level: 1, name: user.name })).toBeVisible();
      await scan(page);
      await page.getByRole('button', { name: 'Change favorites' }).click();
      await expect(page.getByRole('dialog', { name: 'Choose favorites' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);

      await mutate(context.request, 'PATCH', '/api/v1/me/settings', {
        profileVisibility: 'PRIVATE',
      });
      await page.goto(`/u/${other.username}`);
      await expect(page.getByRole('heading', { name: 'This account is private' })).toBeVisible();
      await scan(page);
      await context.close();
    });

    test('public profile as a visitor: public, private and unknown', async ({
      page,
      user,
      browser,
    }) => {
      await addBook(page.request, WORKS.frankenstein, 'READ');
      const priv = newUser('a11y_priv');
      const privContext = await browser.newContext();
      await createOnboardedUser(privContext.request, priv);
      await mutate(privContext.request, 'PATCH', '/api/v1/me/settings', {
        profileVisibility: 'PRIVATE',
      });

      const guest = await (await browser.newContext()).newPage();
      await guest.goto(`/u/${user.username}`);
      await expect(guest.getByRole('heading', { level: 1, name: user.name })).toBeVisible();
      await expect(guest.getByRole('navigation', { name: 'Visitor navigation' })).toBeVisible();
      await scan(guest);

      await guest.goto(`/u/${priv.username}`);
      await expect(guest.getByRole('heading', { name: 'This account is private' })).toBeVisible();
      await scan(guest);

      await guest.goto('/u/nobody_here_x9');
      await expect(
        guest.getByRole('heading', { name: 'We could not find this profile' }),
      ).toBeVisible();
      await scan(guest);
      await privContext.close();
    });

    test('followers modal: own with requests, another reader, empty', async ({
      page,
      user,
      browser,
    }) => {
      const context = await browser.newContext();
      const fan = newUser('a11y_fan');
      const asked = newUser('a11y_ask');
      await createOnboardedUser(context.request, fan);
      const askedContext = await browser.newContext();
      await createOnboardedUser(askedContext.request, asked);

      await page.goto(`/u/${user.username}?list=followers`);
      await expect(page.getByRole('dialog', { name: 'Followers' })).toBeVisible();
      await expect(page.getByText('No followers yet')).toBeVisible();
      await scan(page, ['aria-hidden-focus']);

      await mutate(page.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });
      await followUser(context.request, user.username);
      await answerRequest(page.request, fan.username, 'accept');
      await followUser(askedContext.request, user.username);
      await page.reload();
      await expect(page.getByRole('region', { name: /^Requests/ })).toBeVisible();
      await expect(page.getByRole('link', { name: /Open the profile of/ })).toHaveCount(2);
      await scan(page, ['aria-hidden-focus']);

      await page.goto(`/u/${fan.username}?list=following`);
      await expect(page.getByRole('dialog', { name: 'Following' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
      await context.close();
      await askedContext.close();
    });

    test('notifications: dropdown and page, empty and with rows', async ({ page, user }) => {
      await page.goto('/notifications');
      await expect(page.getByText('You’re all caught up')).toBeVisible();
      await scan(page);

      const { insertNotifications } = await import('../support/notifications');
      const { otherReader } = await import('../support/readers');
      await mutate(page.request, 'PATCH', '/api/v1/me/settings', {
        profileVisibility: 'PRIVATE',
      });
      const fan = await otherReader(page.context().browser()!, 'a11y_nfan');
      await followUser(fan.request, user.username);
      await insertNotifications(user.username, [
        { type: 'IMPORT_FINISHED', data: { importId: 'i1' }, ageSeconds: 5 },
      ]);

      await page.goto('/notifications');
      await expect(
        page.getByRole('list', { name: 'Notifications' }).getByRole('listitem'),
      ).toHaveCount(2);
      await scan(page);

      await page.goto('/home');
      await page.getByRole('button', { name: 'Notifications, 2 unread' }).click();
      await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
      await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(2);
      await scan(page, ['aria-hidden-focus']);
      await fan.close();
    });

    test('stats: empty, a year, a month and an empty range', async ({ page, user }) => {
      void user;
      await page.goto('/stats');
      await expect(page.getByRole('heading', { name: /after your first session/ })).toBeVisible();
      await scan(page);

      const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
        editionRef: EDITIONS.frankenstein280,
      });
      await logSession(page.request, id, { page: 140 });
      await lifecycle(page.request, id, 'finish');
      for (const query of ['', '?period=month']) {
        await page.goto(`/stats${query}`);
        await expect(page.getByRole('heading', { name: 'Records' })).toBeVisible();
        await scan(page);
      }
      await page.goto('/stats');
      await page.getByRole('region', { name: 'Top authors' }).getByRole('button').first().click();
      await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(1);
      await scan(page);
      await page.goto('/stats?period=custom&from=2020-01-01&to=2020-02-01');
      await expect(page.getByText('No reading in this period')).toBeVisible();
      await scan(page);
    });

    // On its own: a year of calendar cells makes a scan slow.
    test('stats: all time, with a calendar day selected', async ({ page, user }) => {
      void user;
      const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
        editionRef: EDITIONS.frankenstein280,
      });
      await logSession(page.request, id, { page: 140 });
      await lifecycle(page.request, id, 'finish');
      await page.goto('/stats?period=all');
      await page.getByRole('gridcell', { name: /140 pages/ }).click();
      await scan(page);
    });

    test('home for a new user and with a log progress modal', async ({ page, user }) => {
      void user;
      await page.goto('/home');
      await expect(
        page.getByRole('heading', { name: "Start by adding the book you're reading" }),
      ).toBeVisible();
      await scan(page);

      await addBook(page.request, WORKS.frankenstein, 'READING', {
        editionRef: EDITIONS.frankenstein280,
      });
      await page.reload();
      await page.getByRole('button', { name: 'Log progress: Frankenstein' }).click();
      await expect(page.getByRole('dialog', { name: 'Log progress' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
    });

    test('open menus and dialogs', async ({ page, user }) => {
      void user;
      await addBook(page.request, WORKS.dracula, 'READING');
      await page.goto('/library');
      await page.getByRole('button', { name: 'More actions for Dracula' }).click();
      await expect(page.getByRole('menu')).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
      await page.getByRole('menuitem', { name: 'Remove from library' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      // Radix hides the page behind a modal with aria-hidden and traps focus; axe still flags it.
      await scan(page, ['aria-hidden-focus']);
    });

    test('book detail with its tabs and dialogs', async ({ page, user }) => {
      void user;
      const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
        editionRef: EDITIONS.frankenstein280,
      });
      await logSession(page.request, id, { page: 100 });
      const tag = await createTag(page.request, 'Gothic', 'WINE');
      await setBookTags(page.request, id, [tag]);
      await page.goto(`/library/${id}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Frankenstein' })).toBeVisible();
      await page.getByRole('tab', { name: 'Sessions' }).click();
      await expect(page.getByText('0 → 100')).toBeVisible();
      await scan(page);

      await page.getByRole('tab', { name: 'Readings' }).click();
      await expect(page.getByText(/in progress/)).toBeVisible();
      await scan(page);

      await page.getByRole('button', { name: 'Edit dates of reading 1' }).click();
      await expect(page.getByRole('dialog', { name: 'Edit dates of reading 1' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
      await page.keyboard.press('Escape');

      await page.getByRole('tab', { name: 'Sessions' }).click();
      await page.getByRole('button', { name: /Edit session of/ }).click();
      await expect(page.getByRole('dialog', { name: 'Edit session' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
    });

    test('book privacy menu and hidden mark', async ({ page, user }) => {
      void user;
      const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
        editionRef: EDITIONS.frankenstein280,
      });
      await page.goto(`/library/${id}`);
      await page.getByRole('button', { name: 'More actions for Frankenstein' }).click();
      await page.getByRole('menuitem', { name: 'Hide from my profile' }).click();
      await expect(page.getByText('Hidden from your profile')).toBeVisible();
      await scan(page);
      await page.getByRole('button', { name: 'More actions for Frankenstein' }).click();
      await expect(page.getByRole('menuitemradio', { name: 'Inherit (Private)' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
    });

    test('annotations tab and its forms', async ({ page, user }) => {
      void user;
      const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
        editionRef: EDITIONS.frankenstein280,
      });
      await page.goto(`/library/${id}`);
      await expect(
        page.getByRole('heading', { name: 'No highlights or bookmarks yet' }),
      ).toBeVisible();
      await scan(page);
      const annotation = await addAnnotation(page.request, id, {
        type: 'HIGHLIGHT',
        text: 'Beware; for I am fearless.',
        page: 10,
      });
      await addNote(page.request, annotation, 'A thought.');
      await page.reload();
      await expect(page.getByText('A thought.')).toBeVisible();
      await scan(page);

      await page.getByRole('button', { name: 'Add highlight' }).click();
      await expect(page.getByRole('dialog', { name: 'Add highlight' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
    });

    test('review tab', async ({ page, user }) => {
      void user;
      const id = await addBook(page.request, WORKS.frankenstein, 'READ', {
        editionRef: EDITIONS.frankenstein280,
      });
      await page.goto(`/library/${id}?tab=review`);
      await expect(page.getByRole('heading', { name: 'No review yet' })).toBeVisible();
      await scan(page);
      await page.getByRole('button', { name: 'Write a review' }).click();
      await page.getByRole('group', { name: 'Visibility' }).getByText('Public').click();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText('Answer this to publish your review.')).toBeVisible();
      await scan(page);
      await putReview(page.request, id, {
        body: 'Worth it.',
        visibility: 'PUBLIC',
        containsSpoilers: true,
      });
      await page.reload();
      await expect(page.getByText('Contains spoilers')).toBeVisible();
      await scan(page);
    });

    test('log progress modal and finish dialog', async ({ page, user }) => {
      void user;
      await addBook(page.request, WORKS.pride, 'READING', { editionRef: EDITIONS.prideNoPages });
      await page.goto('/library');
      await page.getByRole('button', { name: 'More actions for Pride and Prejudice' }).click();
      await page.getByRole('menuitem', { name: 'Log progress' }).click();
      const modal = page.getByRole('dialog', { name: 'Log progress' });
      await expect(modal).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
      await modal.getByLabel('Current percentage').fill('100');
      await modal.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog', { name: 'Did you finish it?' })).toBeVisible();
      await scan(page, ['aria-hidden-focus']);
    });
  });
}

test.describe('not found', () => {
  test('a visitor gets a translated page with one heading and a way out', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(page).toHaveTitle('Page not found · Verso');
    await scan(page);
    await page.getByRole('link', { name: 'Go to the start page' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('a signed-in reader goes back to Home', async ({ page, user }) => {
    void user;
    await page.goto('/no-such-page');
    await page.getByRole('link', { name: 'Go to Home' }).click();
    await expect(page).toHaveURL(/\/home$/);
  });

  test.describe('in Spanish', () => {
    test.use({ locale: 'es-ES', colorScheme: 'dark' });

    test('is translated', async ({ page }) => {
      await page.goto('/no-such-page');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
      ).toBeVisible();
      await scan(page);
    });
  });
});

test.describe('page titles', () => {
  test('every screen has its own title', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const screens = await seedScreens(page, browser);
    const groups = [
      [page, screens.signedIn],
      [screens.visitorPage, screens.visitor],
      [screens.onboardingPage, screens.onboarding],
    ] as const;
    for (const [target, list] of groups) {
      for (const [path, title] of list) {
        await openScreen(target, path);
        await expect(target, path).toHaveTitle(fullTitle(title));
      }
    }
    await screens.close();
  });

  test('every screen with a header offers the skip link first', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const screens = await seedScreens(page, browser);
    const withHeader = screens.visitor.filter(([path]) => path === '/' || path.startsWith('/u/'));
    const groups = [
      // An unknown address has no header, so nothing to skip.
      [page, screens.signedIn.filter(([path]) => path !== '/no-such-page')],
      [screens.visitorPage, withHeader],
    ] as const;
    for (const [target, list] of groups) {
      for (const [path] of list) {
        await openScreen(target, path);
        // The order of the page, not a key press: /search puts the focus in its field.
        const first = await target.evaluate(() =>
          document
            .querySelector('body a[href], body button, body input, body select, body textarea')
            ?.textContent?.trim(),
        );
        expect(first, path).toBe('Skip to content');
      }
    }
    await screens.close();
  });

  test('book, work, author and series pages are titled by name', async ({ page, user }) => {
    void user;
    const id = await addBook(page.request, WORKS.frankenstein, 'READ');
    await page.goto(`/library/${id}`);
    await expect(page).toHaveTitle('Frankenstein · Verso');
    // Client-side navigation must not leave the old title behind.
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Library' })
      .click();
    await expect(page).toHaveTitle('Library · Verso');
    await page.goto(`/works/${encodeURIComponent(WORKS.dracula.ref)}`);
    await expect(page).toHaveTitle('Dracula · Verso');
    await page.getByRole('link', { name: 'Bram Stoker' }).first().click();
    await expect(page).toHaveTitle('Bram Stoker · Verso');
  });

  test('titles are in Spanish for a Spanish reader', async ({ page, user }) => {
    void user;
    await mutate(page.request, 'PATCH', '/api/v1/me/settings', { locale: 'es' });
    await page.goto('/library');
    await expect(page).toHaveTitle('Biblioteca · Verso');
  });
});

test.describe('keyboard', () => {
  test('the first Tab offers "Skip to content" and Enter moves focus past the header', async ({
    page,
    user,
    browser,
  }) => {
    // Signed in, the profile swaps the visitor frame for the shell once the session loads, so
    // the check waits for the account menu before it presses Tab.
    const check = async (target: typeof page, path: string, ready: string, signedIn: boolean) => {
      await target.goto(path);
      await expect(target.getByRole('heading', { level: 1, name: ready })).toBeVisible();
      if (signedIn) {
        await expect(target.getByRole('button', { name: 'Account menu' })).toBeVisible();
      }
      await target.keyboard.press('Tab');
      const skip = target.getByRole('link', { name: 'Skip to content' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      await target.keyboard.press('Enter');
      await expect(target.locator('#content')).toBeFocused();
    };
    await check(page, '/library', 'Library', true);
    await check(page, `/u/${user.username}`, user.name, true);

    const guest = await (await browser.newContext()).newPage();
    await check(guest, `/u/${user.username}`, user.name, false);
    await check(guest, '/', 'Your library. Your ritual.', false);
    await guest.context().close();
  });

  test('sign-in is fully operable with the keyboard', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').focus();
    await page.keyboard.type('nobody@e2e.verso.local');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Verso-e2e-pass-1');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  });

  test('menus close with Escape and return focus to their trigger', async ({ page, user }) => {
    void user;
    await page.goto('/home');
    const trigger = page.getByRole('button', { name: 'Account menu' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('the dialog traps focus and Escape restores it to the opener', async ({ page, user }) => {
    void user;
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    const more = page.getByRole('button', { name: 'More actions for Dracula' });
    await more.click();
    await page.getByRole('menuitem', { name: 'Remove from library' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      await expect(dialog.locator(':focus')).toHaveCount(1);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test('reduced motion is respected (no animation on dialogs)', async ({ page, user }) => {
    void user;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await addBook(page.request, WORKS.dracula, 'READING');
    await page.goto('/library');
    await page.getByRole('button', { name: 'More actions for Dracula' }).click();
    await page.getByRole('menuitem', { name: 'Remove from library' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const duration = await page
      .getByRole('dialog')
      .evaluate((el) => getComputedStyle(el).animationDuration);
    expect(['0s', '0.01ms', '1e-05s']).toContain(duration);
  });
});
