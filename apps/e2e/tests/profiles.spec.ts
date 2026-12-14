import type { APIRequestContext } from '@playwright/test';
import { test, expect } from '../fixtures';
import { approveFollower } from '../support/follows';
import { mutate } from '../support/http';
import {
  addAnnotation,
  addBook,
  addNote,
  EDITIONS,
  putReview,
  WORKS,
} from '../support/library-api';
import { profile, profilePath, type Tab } from '../support/profile-api';
import { createOnboardedUser, newUser } from '../support/users';

const TABS: Tab[] = ['library', 'reviews', 'highlights'];

/** One shown book with a public review and highlight, one hidden book, and private items. */
async function fillProfile(request: APIRequestContext): Promise<void> {
  const shown = await addBook(request, WORKS.frankenstein, 'READ', {
    editionRef: EDITIONS.frankenstein280,
  });
  const hidden = await addBook(request, WORKS.pride, 'READ', { editionRef: EDITIONS.pride480 });
  await mutate(request, 'PATCH', `/api/v1/library/${hidden}`, { hiddenFromProfile: true });
  for (const id of [shown, hidden]) {
    await putReview(request, id, {
      body: id === shown ? 'A shown review.' : 'A hidden review.',
      visibility: 'PUBLIC',
      containsSpoilers: false,
    });
  }
  const highlight = await addAnnotation(request, shown, {
    type: 'HIGHLIGHT',
    page: 10,
    text: 'A public line.',
    visibility: 'PUBLIC',
  });
  await addNote(request, highlight, 'A note that follows its highlight.');
  await addAnnotation(request, shown, {
    type: 'HIGHLIGHT',
    page: 11,
    text: 'A private line.',
    visibility: 'PRIVATE',
  });
}

test.describe('profile reads (M8.2)', () => {
  test('a visitor reads a public profile without hidden books or private items', async ({
    page,
    user,
    playwright,
    baseURL,
  }) => {
    await fillProfile(page.request);
    const visitor = await playwright.request.newContext({ baseURL });

    expect(await profile(visitor, user.username)).toMatchObject({
      username: user.username,
      relationship: 'NONE',
      canViewContent: true,
    });
    expect(await profile(visitor, user.username, 'library')).toMatchObject({
      items: [{ title: WORKS.frankenstein.title, status: 'READ' }],
      counts: { ALL: 1 },
    });
    expect(await profile(visitor, user.username, 'reviews')).toMatchObject({
      items: [{ body: 'A shown review.' }],
    });
    const highlights = await profile(visitor, user.username, 'highlights');
    expect(highlights).toMatchObject({
      items: [{ text: 'A public line.', notes: [{ body: 'A note that follows its highlight.' }] }],
    });
    expect(JSON.stringify(highlights)).not.toContain('A private line.');

    // The owner sees the same as anyone else.
    expect(await profile(page.request, user.username, 'highlights')).toEqual(highlights);
    await visitor.dispose();
  });

  test('a private profile opens only to an approved follower', async ({
    page,
    user,
    browser,
    playwright,
    baseURL,
  }) => {
    await fillProfile(page.request);
    await mutate(page.request, 'PATCH', '/api/v1/me/settings', { profileVisibility: 'PRIVATE' });
    const context = await browser.newContext();
    const reader = (await context.newPage()).request;
    const friend = newUser('friend');
    await createOnboardedUser(reader, friend);
    const visitor = await playwright.request.newContext({ baseURL });

    for (const request of [visitor, reader]) {
      expect(await profile(request, user.username)).toMatchObject({
        canViewContent: false,
        bio: null,
      });
      for (const tab of TABS) {
        const res = await request.get(profilePath(user.username, tab));
        expect(res.status()).toBe(403);
        expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' });
      }
    }

    await approveFollower(friend.username, user.username);

    expect(await profile(reader, user.username)).toMatchObject({
      relationship: 'FOLLOWING',
      followerCount: 1,
      canViewContent: true,
    });
    expect(await profile(reader, user.username, 'reviews')).toMatchObject({
      items: [{ body: 'A shown review.' }],
    });
    await context.close();
    await visitor.dispose();
  });

  test('an unknown username is not found', async ({ page }) => {
    for (const tab of [undefined, ...TABS]) {
      expect((await page.request.get(profilePath('nobody_here_x9', tab))).status()).toBe(404);
    }
  });
});
