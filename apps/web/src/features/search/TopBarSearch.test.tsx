import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, problem, renderWithProviders } from '../onboarding/test-utils';
import { RECENT_SEARCHES_KEY, resetRecentSearchesMemory } from './recent-searches';
import { TopBarSearch } from './TopBarSearch';

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }));

function work(n: number) {
  return {
    ref: `ol:OL${n}W`,
    title: `Book ${n}`,
    authors: [{ ref: 'ol:OL1A', name: 'Juan Rulfo' }],
    firstPublishYear: 1955,
    coverUrl: null,
    editionCount: 3,
    libraryStatus: null,
  };
}

const noUsers = () => json({ items: [], nextCursor: null, total: 0 });

/** Routes the user search to its own mock, so the book calls can be counted alone (SPEC 44). */
function stubFetch(
  handler: (url: string) => Response,
  users: (url: string) => Response | Promise<Response> = noUsers,
) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => Promise.resolve(handler(String(input))));
  const usersMock = vi.fn((input: RequestInfo | URL) => Promise.resolve(users(String(input))));
  vi.stubGlobal('fetch', (input: RequestInfo | URL) =>
    String(input).startsWith('/api/v1/search/users') ? usersMock(input) : fetchMock(input),
  );
  return Object.assign(fetchMock, { users: usersMock });
}

const sevenWorks = () =>
  json({ items: [1, 2, 3, 4, 5, 6, 7].map(work), moreMatches: [], nextCursor: 'next' });

beforeEach(() => {
  nav.push.mockReset();
  window.localStorage.clear();
  resetRecentSearchesMemory();
});
afterEach(() => vi.unstubAllGlobals());

describe('TopBarSearch', () => {
  it('shows nothing on focus when there are no recents', async () => {
    renderWithProviders(<TopBarSearch />);
    await userEvent.click(screen.getByRole('combobox', { name: 'Search books' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('shows recents on focus, and removes one and clears all', async () => {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(['dune', 'pedro']));
    renderWithProviders(<TopBarSearch />);
    await userEvent.click(screen.getByRole('combobox'));
    expect(await screen.findAllByRole('option')).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: 'Remove dune from recent searches' }));
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBe('["pedro"]');

    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBe('[]');
  });

  it('sends no request for 1 character and one request after the debounce for 2 or more', async () => {
    const fetchMock = stubFetch(sevenWorks);
    renderWithProviders(<TopBarSearch />);
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'd');
    await new Promise((r) => setTimeout(r, 400));
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.type(field, 'un');
    await screen.findByRole('option', { name: /Book 1/ });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('q=dun');
  });

  it('ignores moreMatches and shows no fold control', async () => {
    stubFetch(() => json({ items: [work(1)], moreMatches: [work(2), work(3)], nextCursor: null }));
    renderWithProviders(<TopBarSearch />);
    await userEvent.type(screen.getByRole('combobox'), 'dun');
    await screen.findByRole('option', { name: /Book 1/ });
    expect(screen.queryByRole('option', { name: /Book 2/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more matches/i })).not.toBeInTheDocument();
  });

  it('lists at most 5 works plus the see-all item', async () => {
    stubFetch(sevenWorks);
    renderWithProviders(<TopBarSearch />);
    await userEvent.type(screen.getByRole('combobox'), 'book');
    await screen.findByRole('option', { name: /Book 5/ });
    expect(screen.queryByRole('option', { name: /Book 6/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(6);
    expect(screen.getByRole('option', { name: 'See all results' })).toBeInTheDocument();
  });

  it('opens the results page on Enter and stores the text in recents', async () => {
    stubFetch(sevenWorks);
    renderWithProviders(<TopBarSearch />);
    await userEvent.type(screen.getByRole('combobox'), 'Pedro{Enter}');
    expect(nav.push).toHaveBeenCalledWith('/search?q=Pedro');
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBe('["Pedro"]');
  });

  it('moves with the arrow keys, updates aria-activedescendant and opens the work on Enter', async () => {
    stubFetch(sevenWorks);
    renderWithProviders(<TopBarSearch />);
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'book');
    await screen.findByRole('option', { name: /Book 1/ });
    expect(field).toHaveAttribute('aria-expanded', 'true');
    expect(field).not.toHaveAttribute('aria-activedescendant');

    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const second = screen.getAllByRole('option')[1] as HTMLElement;
    expect(field).toHaveAttribute('aria-activedescendant', second.id);
    expect(second).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{ArrowUp}{Enter}');
    expect(nav.push).toHaveBeenCalledWith('/works/ol%3AOL1W');
  });

  it('wraps from the last option to the first and up from none to the last', async () => {
    stubFetch(sevenWorks);
    renderWithProviders(<TopBarSearch />);
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'book');
    await screen.findByRole('option', { name: /Book 1/ });
    const options = screen.getAllByRole('option');
    await userEvent.keyboard('{ArrowUp}');
    expect(field).toHaveAttribute('aria-activedescendant', options.at(-1)?.id);
    await userEvent.keyboard('{ArrowDown}');
    expect(field).toHaveAttribute('aria-activedescendant', options[0]?.id);
  });

  it('closes on Escape keeping the text, and on a click outside', async () => {
    stubFetch(sevenWorks);
    renderWithProviders(
      <div>
        <TopBarSearch />
        <button type="button">outside</button>
      </div>,
    );
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'book');
    await screen.findByRole('option', { name: /Book 1/ });
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field).toHaveValue('book');

    await userEvent.type(field, 's');
    await screen.findByRole('listbox');
    await userEvent.click(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('shows the no-match message for an empty result', async () => {
    stubFetch(() => json({ items: [], moreMatches: [], nextCursor: null }));
    renderWithProviders(<TopBarSearch />);
    await userEvent.type(screen.getByRole('combobox'), 'zzzz');
    expect(await screen.findByText('No books match ‘zzzz’')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'See all results' })).toBeInTheDocument();
  });

  it('shows an error with retry and still opens the results page on Enter', async () => {
    let fail = true;
    stubFetch(() => (fail ? problem(500, 'INTERNAL') : sevenWorks()));
    renderWithProviders(<TopBarSearch />);
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'dune');
    expect(await screen.findByRole('alert')).toHaveTextContent('Search is not available');

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('option', { name: /Book 1/ });

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/search?q=dune'));
  });

  it('opens the results page from the see-all item', async () => {
    stubFetch(sevenWorks);
    renderWithProviders(<TopBarSearch />);
    await userEvent.type(screen.getByRole('combobox'), 'book');
    await userEvent.click(await screen.findByRole('option', { name: 'See all results' }));
    expect(nav.push).toHaveBeenCalledWith('/search?q=book');
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBe('["book"]');
  });

  it('keeps only options inside the listbox and exposes the shortcut', async () => {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(['dune']));
    renderWithProviders(<TopBarSearch />);
    const field = screen.getByRole('combobox');
    expect(field).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
    expect(field).toHaveAttribute('title', 'Press Ctrl+K or ⌘K to search');
    await userEvent.click(field);
    const listbox = await screen.findByRole('listbox');
    expect(field).toHaveAttribute('aria-controls', listbox.id);
    expect(listbox.querySelectorAll('button')).toHaveLength(0);
    expect(listbox.children).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Remove dune from recent searches' })).toBeVisible();
  });

  it('keeps buttons and status outside the listbox in search mode', async () => {
    let fail = true;
    stubFetch(() => (fail ? problem(500, 'INTERNAL') : sevenWorks()));
    renderWithProviders(<TopBarSearch />);
    await userEvent.type(screen.getByRole('combobox'), 'dune');
    const alert = await screen.findByRole('alert');
    const listbox = screen.getByRole('listbox');
    expect(listbox).not.toContainElement(alert);
    expect(listbox.querySelectorAll('button')).toHaveLength(0);
    fail = false;
  });

  it('shows the error, not stale results, when a new query fails', async () => {
    stubFetch((url) => (url.includes('q=dunex') ? problem(500, 'INTERNAL') : sevenWorks()));
    renderWithProviders(<TopBarSearch />);
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'dune');
    await screen.findByRole('option', { name: /Book 1/ });
    await userEvent.type(field, 'x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Search is not available');
    expect(screen.queryByRole('option', { name: /Book 1/ })).not.toBeInTheDocument();
  });

  it('aborts the in-flight request when the query changes', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).startsWith('/api/v1/search/users')) return Promise.resolve(noUsers());
        if (init?.signal) signals.push(init.signal);
        // The first request never settles on its own: only an abort ends it.
        if (String(input).includes('q=dune&') || String(input).endsWith('q=dune')) {
          return new Promise<Response>(() => {});
        }
        return Promise.resolve(sevenWorks());
      }),
    );
    renderWithProviders(<TopBarSearch />);
    const field = screen.getByRole('combobox');
    await userEvent.type(field, 'dune');
    await waitFor(() => expect(signals).toHaveLength(1));
    await userEvent.type(field, 'x');
    await waitFor(() => expect(signals).toHaveLength(2));
    expect(signals[0]?.aborted).toBe(true);
  });

  describe('users group (SPEC 44)', () => {
    const user = (n: number, extra: Record<string, unknown> = {}) => ({
      id: `u${n}`,
      username: `ali${n}`,
      name: `Ali ${n}`,
      image: null,
      profileVisibility: 'PUBLIC',
      ...extra,
    });
    const usersOf = (items: unknown[]) => () =>
      json({ items, nextCursor: null, total: items.length });

    it('lists up to 5 users under the books, with the lock badge, and opens a profile', async () => {
      stubFetch(
        sevenWorks,
        usersOf(
          [1, 2, 3, 4, 5, 6].map((n) => user(n, n === 2 ? { profileVisibility: 'PRIVATE' } : {})),
        ),
      );
      renderWithProviders(<TopBarSearch />);
      await userEvent.type(screen.getByRole('combobox'), 'ali');
      const group = await screen.findByRole('group', { name: 'Users' });
      expect(within(group).getAllByRole('option')).toHaveLength(5);
      expect(within(group).getByText('Private')).toBeInTheDocument();
      await userEvent.click(within(group).getByRole('option', { name: /Ali 1/ }));
      expect(nav.push).toHaveBeenCalledWith('/u/ali1');
    });

    it('reaches a user with the arrow keys and opens it with Enter', async () => {
      stubFetch(
        () => json({ items: [work(1)], moreMatches: [], nextCursor: null }),
        usersOf([user(1)]),
      );
      renderWithProviders(<TopBarSearch />);
      const field = screen.getByRole('combobox');
      await userEvent.type(field, 'ali');
      await screen.findByRole('option', { name: /Ali 1/ });
      await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
      expect(nav.push).toHaveBeenCalledWith('/u/ali1');
    });

    it('draws no group when the users request fails and keeps the books', async () => {
      stubFetch(sevenWorks, () => problem(500, 'INTERNAL'));
      renderWithProviders(<TopBarSearch />);
      await userEvent.type(screen.getByRole('combobox'), 'dune');
      expect(await screen.findByRole('option', { name: /Book 1/ })).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Users' })).not.toBeInTheDocument();
    });

    it('still shows users when no book matches', async () => {
      stubFetch(() => json({ items: [], moreMatches: [], nextCursor: null }), usersOf([user(1)]));
      renderWithProviders(<TopBarSearch />);
      await userEvent.type(screen.getByRole('combobox'), 'ali');
      expect(await screen.findByRole('option', { name: /Ali 1/ })).toBeInTheDocument();
      expect(await screen.findByText(/No books match/)).toBeInTheDocument();
    });
  });
});
