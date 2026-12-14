import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { LibraryItem, LibraryResponse, LibraryTag } from '@verso/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';
import { LibraryPage } from './LibraryPage';

const nav = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const errors = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: errors, success: vi.fn() } }));

const t = messages.en.libraryPage;
const id = (n: number) => `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`;

const POETRY: LibraryTag = { id: id(7), name: 'Poetry', color: 'WINE' };
const LOANED: LibraryTag = { id: id(8), name: 'Loaned', color: 'NAVY' };
const SHELF: LibraryTag = { id: id(9), name: 'Shelf', color: 'SAND' };
const TAGS = [LOANED, POETRY, SHELF];

const book: LibraryItem = {
  userBookId: id(1),
  status: 'WANT_TO_READ',
  readCount: 0,
  editionRef: 'ol:OL1M',
  workRef: id(101),
  title: 'Book 1',
  authors: ['Juan Rulfo'],
  coverUrl: null,
  rating: null,
  hiddenFromProfile: false,
  addedAt: '2026-03-04T05:06:07.000Z',
  finishedOn: null,
  progress: null,
  tags: [],
};

type Put = (tagIds: string[]) => Response | Promise<Response>;

/** The page over one stored book. A filter by tag hides it once it loses the tag. */
function open(options: { stored?: LibraryTag[]; tags?: LibraryTag[]; put?: Put } = {}) {
  const tags = options.tags ?? TAGS;
  const store = { tags: options.stored ?? [] };
  const save = (tagIds: string[]) => {
    store.tags = tags.filter((tag) => tagIds.includes(tag.id));
    return json({ userBookId: book.userBookId, tags: store.tags });
  };
  const fetchMock = mockApi({
    'GET /api/v1/library': (_init, url) => {
      const wanted = new URL(url, 'http://test').searchParams.get('tags');
      const matches = !wanted || store.tags.some((tag) => wanted.includes(tag.id));
      const response: LibraryResponse = {
        items: matches ? [{ ...book, tags: store.tags }] : [],
        nextCursor: null,
        counts: { ALL: 1, READING: 0, READ: 0, WANT_TO_READ: 1, ABANDONED: 0 },
        total: 1,
        tags,
      };
      return json(response);
    },
    'GET /api/v1/me': () => json(baseMe),
    [`PUT /api/v1/library/${book.userBookId}/tags`]: (init) => {
      const { tagIds } = bodyOf(init) as { tagIds: string[] };
      return options.put ? options.put(tagIds) : save(tagIds);
    },
  });
  renderWithProviders(<LibraryPage />);
  const calls = (method: string) =>
    fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);
  const loads = () => calls('GET').filter(([url]) => String(url).includes('/library')).length;
  const sent = () => calls('PUT').map(([, init]) => (bodyOf(init) as { tagIds: string[] }).tagIds);
  return { store, save, sent, loads };
}

const openMenu = async () => {
  await userEvent.click(
    await screen.findByRole('button', { name: t.more.replace('{title}', 'Book 1') }),
  );
  return screen.getByRole('menu');
};

const item = (name: string) => screen.getByRole('menuitemcheckbox', { name });

// jsdom lacks what Radix calls.
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

beforeEach(() => {
  nav.search = '';
  errors.mockReset();
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('library card menu: tags', () => {
  it('lists every tag with the book ones checked, and the manage link', async () => {
    open({ stored: [POETRY] });

    const menu = await openMenu();

    expect(within(menu).getAllByRole('menuitemcheckbox')).toHaveLength(3);
    expect(item('Poetry')).toHaveAttribute('aria-checked', 'true');
    expect(item('Loaned')).toHaveAttribute('aria-checked', 'false');
    expect(within(menu).getByRole('menuitem', { name: t.manageTags })).toHaveAttribute(
      'href',
      '/settings/tags',
    );
  });

  it('shows only the manage link under the statuses without tags', async () => {
    open({ tags: [] });

    const menu = await openMenu();

    expect(within(menu).queryByRole('menuitemcheckbox')).not.toBeInTheDocument();
    expect(within(menu).queryByText(t.bookTags.group)).not.toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: t.manageTags })).toBeVisible();
  });

  it('flips at once, stays open and reloads only when the menu closes', async () => {
    let answer: (() => void) | undefined;
    const page = open({
      put: (tagIds) =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(page.save(tagIds));
        }),
    });
    await openMenu();

    await userEvent.click(item('Poetry'));

    expect(item('Poetry')).toHaveAttribute('aria-checked', 'true');
    await waitFor(() => expect(answer).toBeDefined());
    answer?.();
    await waitFor(() => expect(page.store.tags).toEqual([POETRY]));
    expect(screen.getByRole('menu')).toBeVisible();
    expect(page.loads()).toBe(1);

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(page.loads()).toBe(2));
  });

  it('does not reload after a menu without changes', async () => {
    const page = open();
    await openMenu();

    await userEvent.keyboard('{Escape}');

    expect(page.loads()).toBe(1);
  });

  it('sends fast toggles one after another, each with the full set', async () => {
    const waiting: (() => void)[] = [];
    const page = open({
      put: (tagIds) =>
        new Promise<Response>((resolve) => waiting.push(() => resolve(page.save(tagIds)))),
    });
    await openMenu();

    await userEvent.click(item('Poetry'));
    await userEvent.click(item('Loaned'));
    await userEvent.click(item('Poetry'));

    expect(page.sent()).toHaveLength(1);
    for (let done = 0; done < 3; done++) {
      await waitFor(() => expect(waiting.length).toBeGreaterThan(done));
      waiting[done]?.();
    }
    await waitFor(() => expect(page.store.tags).toEqual([LOANED]));
    expect(page.sent()).toEqual([[POETRY.id], [LOANED.id, POETRY.id], [LOANED.id]]);
    expect(item('Loaned')).toHaveAttribute('aria-checked', 'true');
    expect(item('Poetry')).toHaveAttribute('aria-checked', 'false');
  });

  it.each([
    [422, 'TAG_NOT_FOUND', t.bookTags.notFound],
    [404, 'NOT_FOUND', messages.en.library.statusErrors.notFound],
    [429, 'RATE_LIMITED', messages.en.common.rateLimited],
    [500, 'INTERNAL_ERROR', t.bookTags.save],
  ])('shows the stored tags after a %i %s', async (status, code, message) => {
    open({ put: () => problem(status, code) });
    await openMenu();

    await userEvent.click(item('Poetry'));

    await waitFor(() => expect(errors).toHaveBeenCalledWith(message));
    await waitFor(() => expect(item('Poetry')).toHaveAttribute('aria-checked', 'false'));
  });

  it('drops a filtered card only after the menu closes and keeps the focus', async () => {
    nav.search = `tags=${POETRY.id}`;
    const page = open({ stored: [POETRY] });
    await openMenu();

    await userEvent.click(item('Poetry'));
    await waitFor(() => expect(page.store.tags).toEqual([]));
    expect(screen.getByRole('menu')).toBeVisible();

    await userEvent.keyboard('{Escape}');

    expect(await screen.findByRole('heading', { name: t.emptyTagsHeading })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('tab', { name: /^All/ })).toHaveFocus());
  });
});

describe('library card menu: two books saving', () => {
  it('does not reload while the save of another card is still on its way', async () => {
    const second: LibraryItem = { ...book, userBookId: id(2), workRef: id(102), title: 'Book 2' };
    const waiting: Record<string, () => void> = {};
    const stored: Record<string, LibraryTag[]> = { [book.userBookId]: [], [second.userBookId]: [] };
    const put = (userBookId: string) => (init: RequestInit | undefined) =>
      new Promise<Response>((resolve) => {
        const { tagIds } = bodyOf(init) as { tagIds: string[] };
        waiting[userBookId] = () => {
          stored[userBookId] = TAGS.filter((tag) => tagIds.includes(tag.id));
          resolve(json({ userBookId, tags: stored[userBookId] }));
        };
      });
    const fetchMock = mockApi({
      'GET /api/v1/library': () =>
        json({
          items: [book, second].map((item) => ({ ...item, tags: stored[item.userBookId] })),
          nextCursor: null,
          counts: { ALL: 2, READING: 0, READ: 0, WANT_TO_READ: 2, ABANDONED: 0 },
          total: 2,
          tags: TAGS,
        }),
      'GET /api/v1/me': () => json(baseMe),
      [`PUT /api/v1/library/${book.userBookId}/tags`]: put(book.userBookId),
      [`PUT /api/v1/library/${second.userBookId}/tags`]: put(second.userBookId),
    });
    renderWithProviders(<LibraryPage />);
    const loads = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).split('?')[0] === '/api/v1/library')
        .length;
    const toggleOn = async (title: string) => {
      await userEvent.click(
        await screen.findByRole('button', { name: t.more.replace('{title}', title) }),
      );
      await userEvent.click(item('Poetry'));
      await userEvent.keyboard('{Escape}');
    };

    await toggleOn('Book 1');
    await toggleOn('Book 2');
    await waitFor(() => expect(Object.keys(waiting)).toHaveLength(2));
    waiting[book.userBookId]?.();
    await waitFor(() => expect(stored[book.userBookId]).toEqual([POETRY]));
    expect(loads()).toBe(1);
    waiting[second.userBookId]?.();

    await waitFor(() => expect(loads()).toBe(2));
  });
});

describe('hiding from the quick menu (SPEC 33)', () => {
  const tp = messages.en.bookPrivacy;

  it.each([
    [false, tp.hideQuick, true],
    [true, tp.showQuick, false],
  ])('sends the other value when hidden is %s', async (hiddenFromProfile, label, sent) => {
    const fetchMock = mockApi({
      'GET /api/v1/library': () =>
        json({
          items: [{ ...book, hiddenFromProfile }],
          nextCursor: null,
          counts: { ALL: 1, READING: 0, READ: 0, WANT_TO_READ: 1, ABANDONED: 0 },
          total: 1,
          tags: [],
        } satisfies LibraryResponse),
      'GET /api/v1/me': () => json(baseMe),
      [`PATCH /api/v1/library/${book.userBookId}`]: () =>
        json({
          userBookId: book.userBookId,
          status: book.status,
          readCount: 0,
          editionRef: 'ol:OL1M',
        }),
    });
    renderWithProviders(<LibraryPage />);
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: label }));

    const patches = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(bodyOf(patches()[0]?.[1])).toEqual({ hiddenFromProfile: sent });
  });

  it('says why saving failed and keeps the card unmarked', async () => {
    mockApi({
      'GET /api/v1/library': () =>
        json({
          items: [book],
          nextCursor: null,
          counts: { ALL: 1, READING: 0, READ: 0, WANT_TO_READ: 1, ABANDONED: 0 },
          total: 1,
          tags: [],
        } satisfies LibraryResponse),
      'GET /api/v1/me': () => json(baseMe),
      [`PATCH /api/v1/library/${book.userBookId}`]: () => problem(500, 'INTERNAL_ERROR'),
    });
    renderWithProviders(<LibraryPage />);
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: tp.hideQuick }));

    await waitFor(() => expect(errors).toHaveBeenCalledWith(tp.error));
    expect(screen.queryByText(t.hidden)).toBeNull();
  });
});
