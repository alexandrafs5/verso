import type { Browser, BrowserContext, Page } from '@playwright/test';
import { expect } from '../fixtures';
import { createAdminUser } from './admin';
import { mutate } from './http';
import {
  addAnnotation,
  addBook,
  createManualBook,
  createTag,
  EDITIONS,
  logSession,
  publishReview,
  setBookTags,
  WORKS,
} from './library-api';
import { otherReader, uniqueLabel } from './readers';
import { newUser, registerVerified, signInApi, type TestUser } from './users';

/** A route and the title it must have, without the " · Verso" ending. */
export type Screen = [path: string, title: string];

export type Screens = {
  user: TestUser;
  signedIn: Screen[];
  visitor: Screen[];
  /** Opened with `onboardingPage`: a reader who has a username and has not finished. */
  onboarding: Screen[];
  visitorPage: Page;
  onboardingPage: Page;
  close(): Promise<void>;
};

/** The path of the page a link leads to, for the routes whose ids only the app knows. */
async function pathBehind(page: Page, from: string, link: string, url: RegExp): Promise<string> {
  await page.goto(from);
  await page.getByRole('link', { name: link }).first().click();
  await expect(page).toHaveURL(url);
  return new URL(page.url()).pathname;
}

/** Every route of the app with data on it. `page` ends up signed in as an admin. */
export async function seedScreens(page: Page, browser: Browser): Promise<Screens> {
  const user = await createAdminUser(page.request);
  const id = await addBook(page.request, WORKS.frankenstein, 'READING', {
    editionRef: EDITIONS.frankenstein280,
  });
  await logSession(page.request, id, { page: 100 });
  await addAnnotation(page.request, id, {
    type: 'HIGHLIGHT',
    text: 'Beware; for I am fearless, and therefore powerful.',
    page: 10,
  });
  await setBookTags(page.request, id, [await createTag(page.request, 'Gothic', 'WINE')]);
  await publishReview(page.request, WORKS.dracula, { body: 'Worth it.', rating: 80 });

  const creator = await otherReader(browser, `sc${uniqueLabel()}`);
  const manualTitle = `Manual ${uniqueLabel()}`;
  const manual = await createManualBook(creator.request, { title: manualTitle });
  // A spoiler review and a long one, so their "Show" and "Show more" buttons are on screen.
  await publishReview(creator.request, WORKS.pride, { body: 'The ending.', spoilers: true });
  await publishReview(creator.request, WORKS.dracula, { body: 'A long review. '.repeat(100) });
  await creator.close();

  const dracula = `/works/${encodeURIComponent(WORKS.dracula.ref)}`;
  const pride = `/works/${encodeURIComponent(WORKS.pride.ref)}`;
  const author = await pathBehind(page, dracula, 'Bram Stoker', /\/authors\//);
  const series = await pathBehind(page, pride, 'Part of Jane Austen Novels', /\/series\//);

  const visitorContext: BrowserContext = await browser.newContext();
  const onboardingContext: BrowserContext = await browser.newContext();
  const fresh = newUser('steps');
  await registerVerified(onboardingContext.request, fresh);
  await signInApi(onboardingContext.request, fresh);
  await mutate(onboardingContext.request, 'PATCH', '/api/v1/me', { username: fresh.username });

  const profile = `${user.name} (@${user.username})`;
  return {
    user,
    signedIn: [
      ['/home', 'Home'],
      ['/library', 'Library'],
      ['/library?view=list', 'Library'],
      [`/library/${id}`, 'Frankenstein'],
      [`/library/${id}?tab=sessions`, 'Frankenstein'],
      [`/library/${id}?tab=readings`, 'Frankenstein'],
      [`/library/${id}?tab=review`, 'Frankenstein'],
      ['/search', 'Search'],
      ['/search?q=dracula', 'Search'],
      ['/search?q=reader&tab=users', 'Search'],
      [dracula, 'Dracula'],
      [pride, 'Pride and Prejudice'],
      [author, 'Bram Stoker'],
      [series, 'Jane Austen Novels'],
      ['/stats', 'Statistics'],
      ['/import', 'Import from Goodreads'],
      ['/books/new', 'Add a book manually'],
      ['/notifications', 'Notifications'],
      [`/u/${user.username}`, profile],
      [`/u/${user.username}?tab=reviews`, profile],
      ['/settings/profile', 'Profile settings'],
      ['/settings/account', 'Account settings'],
      ['/settings/preferences', 'Preferences'],
      ['/settings/privacy', 'Privacy settings'],
      ['/settings/tags', 'Tags'],
      ['/settings/goal', 'Yearly goal'],
      ['/settings/data', 'Data settings'],
      ['/settings/delete', 'Delete account'],
      ['/admin', 'Manual books'],
      [`/admin/manual-books/${manual.workRef}`, 'Review manual book'],
      ['/no-such-page', 'Page not found'],
    ],
    visitor: [
      ['/', 'Verso — Your library. Your ritual.'],
      ['/sign-in', 'Sign in'],
      ['/sign-up', 'Create account'],
      ['/forgot-password', 'Forgot password'],
      ['/reset-password', 'Reset password'],
      ['/reset-password?token=abc', 'Reset password'],
      ['/verify-email', 'Verify your email'],
      [`/u/${user.username}`, profile],
      ['/no-such-page', 'Page not found'],
    ],
    onboarding: Array.from({ length: 8 }, (_, i): Screen => [
      `/onboarding/${i + 1}`,
      'Set up your account',
    ]),
    visitorPage: await visitorContext.newPage(),
    onboardingPage: await onboardingContext.newPage(),
    close: async () => {
      await visitorContext.close();
      await onboardingContext.close();
    },
  };
}

/** Opens a screen and waits until it has its data. */
export async function openScreen(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

export const fullTitle = (title: string) =>
  title.startsWith('Verso') ? title : `${title} · Verso`;
