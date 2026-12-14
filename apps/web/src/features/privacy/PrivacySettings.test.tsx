import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { HiddenItem } from '@verso/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';
import { PrivacySettings } from './PrivacySettings';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.privacyPage;
const id = (n: number) => `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`;
const hiddenBook = (n: number): HiddenItem => ({
  userBookId: id(n),
  workRef: id(100 + n),
  title: `Book ${n}`,
  authors: ['Juan Rulfo'],
  coverUrl: null,
});

type Options = {
  books?: number[];
  me?: () => Response;
  list?: (url: string) => Response;
  patchSettings?: (body: unknown) => Response;
  unhide?: () => Response;
};

function open({ books = [1, 2], me, list, patchSettings, unhide }: Options = {}) {
  const store = { books: books.map(hiddenBook), me: structuredClone(baseMe) };
  const patched: unknown[] = [];
  const fetchMock = mockApi({
    'GET /api/v1/me': () => (me ? me() : json(store.me)),
    'PATCH /api/v1/me/settings': (init) => {
      const body = bodyOf(init);
      patched.push(body);
      if (patchSettings) return patchSettings(body);
      store.me = { ...store.me, settings: { ...store.me.settings, ...(body as object) } };
      return json(store.me);
    },
    'GET /api/v1/library/hidden': (_init, url) =>
      list ? list(url) : json({ items: store.books, nextCursor: null }),
    ...Object.fromEntries(
      books.map((n) => [
        `PATCH /api/v1/library/${id(n)}`,
        () => {
          if (unhide) return unhide();
          store.books = store.books.filter((book) => book.userBookId !== id(n));
          return json({ userBookId: id(n), status: 'READ', readCount: 1, editionRef: 'ol:OL1M' });
        },
      ]),
    ),
  });
  renderWithProviders(<PrivacySettings />);
  return { fetchMock, patched };
}

const radio = (group: string, name: RegExp) =>
  within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name });

beforeEach(() => {
  toasts.error.mockReset();
  toasts.success.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('Settings: privacy', () => {
  it('shows the saved values of both choices', async () => {
    open();
    await screen.findByRole('radiogroup', { name: t.profileLabel });
    expect(radio(t.profileLabel, /^Public/)).toBeChecked();
    expect(radio(t.annotationsLabel, /^Private/)).toBeChecked();
    expect(screen.getByText(t.profileHint)).toBeVisible();
  });

  it('saves the profile visibility at once and toasts', async () => {
    const { patched } = open();
    await screen.findByRole('radiogroup', { name: t.profileLabel });
    await userEvent.click(radio(t.profileLabel, /^Private/));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.saved));
    expect(patched).toEqual([{ profileVisibility: 'PRIVATE' }]);
    await waitFor(() => expect(radio(t.profileLabel, /^Private/)).toBeChecked());
  });

  it('saves the default annotation visibility', async () => {
    const { patched } = open();
    await screen.findByRole('radiogroup', { name: t.annotationsLabel });
    await userEvent.click(radio(t.annotationsLabel, /^Public/));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.saved));
    expect(patched).toEqual([{ defaultAnnotationVisibility: 'PUBLIC' }]);
  });

  it('keeps the old value and shows an error toast when the save fails', async () => {
    open({ patchSettings: () => problem(500, 'INTERNAL') });
    await screen.findByRole('radiogroup', { name: t.profileLabel });
    await userEvent.click(radio(t.profileLabel, /^Private/));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.saveError));
    expect(radio(t.profileLabel, /^Public/)).toBeChecked();
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('shows the rate limit message on a 429', async () => {
    open({ patchSettings: () => problem(429, 'RATE_LIMITED') });
    await screen.findByRole('radiogroup', { name: t.profileLabel });
    await userEvent.click(radio(t.profileLabel, /^Private/));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(messages.en.common.rateLimited));
  });

  it('shows an error with Retry when the settings do not load, then the form', async () => {
    let fail = true;
    open({ me: () => (fail ? problem(500, 'INTERNAL') : json(baseMe)) });
    const retry = await screen.findByRole('button', { name: messages.en.common.retry });
    expect(screen.getByText(t.errorHeading)).toBeVisible();
    fail = false;
    await userEvent.click(retry);
    expect(await screen.findByRole('radiogroup', { name: t.profileLabel })).toBeVisible();
  });
});

describe('Settings: hidden books', () => {
  it('lists the hidden books with their authors', async () => {
    open();
    const list = await screen.findByRole('list', { name: t.hiddenListLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getAllByText('Book 1').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Juan Rulfo')).toHaveLength(2);
  });

  it('shows the books again: the row leaves, with a toast and the focus on the heading', async () => {
    open();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Show Book 1 on your profile' }),
    );
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.shown));
    await waitFor(() => expect(screen.queryAllByText('Book 1')).toHaveLength(0));
    expect(screen.getAllByText('Book 2').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: t.hiddenHeading })).toHaveFocus();
  });

  it('keeps the row and shows an error toast when it fails', async () => {
    open({ unhide: () => problem(500, 'INTERNAL') });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Show Book 1 on your profile' }),
    );
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.showError));
    expect(screen.getAllByText('Book 1').length).toBeGreaterThan(0);
  });

  it('shows the empty state', async () => {
    open({ books: [] });
    expect(await screen.findByText(t.emptyHeading)).toBeVisible();
    expect(screen.getByText(t.emptyBody)).toBeVisible();
  });

  it('shows an error with Retry', async () => {
    let fail = true;
    open({
      list: () =>
        fail ? problem(500, 'INTERNAL') : json({ items: [hiddenBook(1)], nextCursor: null }),
    });
    expect(await screen.findByText(t.hiddenErrorHeading)).toBeVisible();
    fail = false;
    const retry = screen.getAllByRole('button', { name: messages.en.common.retry }).at(-1);
    await userEvent.click(retry!);
    expect((await screen.findAllByText('Book 1')).length).toBeGreaterThan(0);
  });

  it('loads the next page with the cursor', async () => {
    open({
      list: (url) =>
        url.includes('cursor=c1')
          ? json({ items: [hiddenBook(2)], nextCursor: null })
          : json({ items: [hiddenBook(1)], nextCursor: 'c1' }),
    });
    await screen.findAllByText('Book 1');
    await userEvent.click(screen.getByRole('button', { name: /load more/i }));
    expect((await screen.findAllByText('Book 2')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });
});
