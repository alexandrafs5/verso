import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { HomeReadingItem, HomeResponse } from '@verso/shared';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseMe, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { HomeContent } from './HomeContent';

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: nav.back }),
  useSearchParams: () => new URLSearchParams(),
}));

const t = messages.en.home;
const id = (n: number) => `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`;

const days = [
  '2026-12-03',
  '2026-12-04',
  '2026-12-05',
  '2026-12-06',
  '2026-12-07',
  '2026-12-08',
  '2026-12-09',
];

const reading = (n: number, change: Partial<HomeReadingItem> = {}): HomeReadingItem => ({
  userBookId: id(n),
  workRef: id(100 + n),
  title: `Book ${n}`,
  authors: ['Juan Rulfo'],
  coverUrl: null,
  progress: { percentBp: 5000, unit: 'PAGES', style: 'PAGES', currentPage: 150, pageCount: 300 },
  rating: null,
  readCount: 0,
  isReread: false,
  ...change,
});

const home = (change: Partial<HomeResponse> = {}): HomeResponse => ({
  displayName: 'Ada Lovelace',
  timeOfDay: 'MORNING',
  line: null,
  libraryTotal: 3,
  reading: [reading(1)],
  streak: {
    current: 3,
    longest: 5,
    last7: days.map((date, index) => ({ date, read: index >= 4 })),
  },
  goal: { year: 2026, target: 30, finished: 12 },
  month: { pagesRead: 310, booksFinished: 2, avgPagesPerDay: 34 },
  highlights: [],
  wantToRead: {
    items: [
      { userBookId: id(2), workRef: id(102), title: 'Book 2', authors: ['A'], coverUrl: null },
      { userBookId: id(3), workRef: id(103), title: 'Book 3', authors: [], coverUrl: null },
    ],
    total: 2,
  },
  ...change,
});

function open(reply: HomeResponse | (() => Response) = home()) {
  mockApi({
    'GET /api/v1/home': () => (typeof reply === 'function' ? reply() : json(reply)),
    'GET /api/v1/me': () => json(baseMe),
  });
  renderWithProviders(<HomeContent />);
}

beforeEach(() => {
  nav.push.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

const goalHeading = '2026 goal';

/** The heading of the month card: the name of the current month. */
const monthName = (locale: string) =>
  new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date());

describe('HomeContent', () => {
  it('shows a loading status while Home loads', () => {
    mockApi({ 'GET /api/v1/home': () => new Promise<Response>(() => {}) });
    renderWithProviders(<HomeContent />);
    expect(screen.getByRole('status')).toHaveTextContent(t.loading);
  });

  it('greets by time of day with the first name and the second line', async () => {
    open(home({ timeOfDay: 'EVENING', line: { kind: 'STREAK', days: 12 } }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Good evening, Ada' }),
    ).toBeVisible();
    expect(screen.getByText('12 days in a row')).toBeVisible();
  });

  it.each([
    [
      { kind: 'PAGES_LEFT', title: 'Pedro Páramo', pages: 40 } as const,
      '40 pages left in Pedro Páramo · no reading logged today',
    ],
    [{ kind: 'STREAK', days: 1 } as const, '1 day in a row'],
    [{ kind: 'NOT_LOGGED_TODAY' } as const, 'No reading logged today'],
  ])('writes the line %o', async (line, text) => {
    open(home({ line }));
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('shows a card per book being read with progress and Log progress', async () => {
    open(
      home({
        reading: [
          reading(1),
          reading(2, {
            isReread: true,
            readCount: 2,
            progress: {
              percentBp: 2500,
              unit: 'PERCENT',
              style: 'PERCENT',
              currentPage: null,
              pageCount: null,
            },
          }),
        ],
      }),
    );

    const region = await screen.findByRole('region', { name: t.reading.carousel });
    const cards = within(region).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(
      within(cards[0]!).getByRole('link', { name: /Cover of Book 1, by Juan Rulfo/ }),
    ).toHaveAttribute('href', `/library/${id(1)}`);
    expect(within(cards[0]!).getByText('p. 150 of 300')).toBeVisible();
    expect(within(cards[0]!).queryByText(/Reread/)).toBeNull();
    expect(within(cards[1]!).getByText('25%')).toBeVisible();
    expect(within(cards[1]!).getByText('Reread · Read 2×')).toBeVisible();
    expect(within(cards[0]!).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });

  it('opens the Log progress modal from a card', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Log progress: Book 1' }));
    expect(await screen.findByRole('dialog')).toBeVisible();
  });

  it('says so when nothing is being read, and links to Want to read', async () => {
    open(home({ reading: [] }));

    expect(await screen.findByText(t.reading.empty)).toBeVisible();
    expect(screen.getByRole('link', { name: t.reading.emptyAction })).toHaveAttribute(
      'href',
      '/library?status=WANT_TO_READ',
    );
    expect(screen.getByRole('heading', { name: t.streak.heading })).toBeVisible();
  });

  it('shows the streak number and seven marks, filled for the days read', async () => {
    open();
    const card = (await screen.findByRole('heading', { name: t.streak.heading })).closest(
      'section',
    )!;

    expect(card).toHaveTextContent(/3\s*days in a row/);
    const marks = within(within(card).getByRole('list', { name: t.streak.marks })).getAllByRole(
      'listitem',
    );
    expect(marks).toHaveLength(7);
    expect(marks[0]).toHaveTextContent('Dec 3, 2026: not read');
    expect(marks[6]).toHaveTextContent('Dec 9, 2026: read');
  });

  it('shows 1 day in the singular and 0 days with seven empty marks', async () => {
    open(
      home({
        streak: { current: 0, longest: 0, last7: days.map((date) => ({ date, read: false })) },
      }),
    );
    const card = (await screen.findByRole('heading', { name: t.streak.heading })).closest(
      'section',
    )!;
    expect(card).toHaveTextContent(/0\s*days in a row/);
    expect(within(card).getAllByText(/not read/)).toHaveLength(7);
  });

  it('shows the goal with a bar, and a full bar past the target', async () => {
    open();
    const card = (await screen.findByRole('heading', { name: goalHeading })).closest('section')!;
    expect(card).toHaveTextContent(/12\s*of 30 books/);
    expect(within(card).getByText(/^18 to go/)).toBeVisible();
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  });

  it('caps the goal bar at 100%', async () => {
    open(home({ goal: { year: 2026, target: 10, finished: 12 } }));
    const card = (await screen.findByRole('heading', { name: goalHeading })).closest('section')!;
    expect(card).toHaveTextContent(/12\s*of 10 books/);
    expect(within(card).getByText(t.goal.reached)).toBeVisible();
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('links to Settings when there is no goal', async () => {
    open(home({ goal: { year: 2026, target: null, finished: 0 } }));
    expect(await screen.findByRole('link', { name: t.goal.set })).toHaveAttribute(
      'href',
      '/settings/goal',
    );
  });

  it('shows the month numbers', async () => {
    open();
    const card = (await screen.findByRole('heading', { name: monthName('en') })).closest(
      'section',
    )!;
    expect(within(card).getByText('310')).toBeVisible();
    expect(within(card).getByText(t.month.booksFinished)).toBeVisible();
    expect(within(card).getByText('34')).toBeVisible();
  });

  it('shows the recent highlights, each linking to its book', async () => {
    open(
      home({
        highlights: [
          {
            id: id(50),
            userBookId: id(1),
            title: 'Book 1',
            text: 'First line',
            page: 42,
            percentBp: 1400,
          },
          {
            id: id(51),
            userBookId: id(2),
            title: 'Book 2',
            text: 'Second line',
            page: null,
            percentBp: 5000,
          },
        ],
      }),
    );

    const section = (await screen.findByRole('heading', { name: t.highlights.heading })).closest(
      'section',
    )!;
    expect(within(section).getByText('First line')).toBeVisible();
    expect(within(section).getByRole('link', { name: 'Book 1 · p. 42' })).toHaveAttribute(
      'href',
      `/library/${id(1)}`,
    );
    expect(within(section).getByRole('link', { name: 'Book 2 · 50%' })).toHaveAttribute(
      'href',
      `/library/${id(2)}`,
    );
  });

  it('says so when there are no highlights', async () => {
    open();
    expect(await screen.findByText(t.highlights.empty)).toBeVisible();
  });

  it('shows Want to read covers linking to the work page and See all', async () => {
    open();
    const region = await screen.findByRole('list', { name: t.want.row });
    const links = within(region).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', `/works/${id(102)}`);
    expect(screen.getByRole('link', { name: t.want.seeAll })).toHaveAttribute(
      'href',
      '/library?status=WANT_TO_READ',
    );
  });

  it('shows an empty Want to read row with a way to find a book', async () => {
    open(home({ wantToRead: { items: [], total: 0 } }));
    expect(await screen.findByText(t.want.empty)).toBeVisible();
    expect(screen.queryByRole('link', { name: t.want.seeAll })).toBeNull();
    expect(screen.getByRole('link', { name: t.want.find })).toHaveAttribute('href', '/search');
  });

  it('shows only the greeting and the search for a new user', async () => {
    open(home({ libraryTotal: 0, reading: [], wantToRead: { items: [], total: 0 } }));

    expect(await screen.findByRole('heading', { name: t.empty.heading })).toBeVisible();
    expect(screen.queryByRole('heading', { name: t.streak.heading })).toBeNull();
    expect(screen.getByRole('link', { name: /Goodreads/ })).toHaveAttribute('href', '/import');

    await userEvent.type(
      screen.getByRole('searchbox', { name: t.empty.searchLabel }),
      'Pedro Páramo',
    );
    await userEvent.click(screen.getByRole('button', { name: t.empty.searchAction }));
    expect(nav.push).toHaveBeenCalledWith('/search?q=Pedro%20P%C3%A1ramo');
  });

  it('does not search for an empty query', async () => {
    open(home({ libraryTotal: 0, reading: [] }));
    await userEvent.click(await screen.findByRole('button', { name: t.empty.searchAction }));
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('puts the scrollable rows in the tab order, with a name', async () => {
    open();
    const carousel = await screen.findByRole('region', { name: t.reading.carousel });
    expect(carousel).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('list', { name: t.want.row })).toBeVisible();
  });

  it('returns focus to the card button after the modal closes', async () => {
    open();
    const button = await screen.findByRole('button', { name: 'Log progress: Book 1' });
    await userEvent.click(button);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });

  it('writes the greeting, sections and lines in Spanish', async () => {
    mockApi({
      'GET /api/v1/home': () =>
        json(
          home({
            timeOfDay: 'AFTERNOON',
            line: { kind: 'PAGES_LEFT', title: 'Pedro Páramo', pages: 1 },
          }),
        ),
      'GET /api/v1/me': () => json(baseMe),
    });
    render(
      <NextIntlClientProvider locale="es" messages={messages.es}>
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          <HomeContent />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Buenas tardes, Ada' }),
    ).toBeVisible();
    expect(
      screen.getByText('Queda 1 página de Pedro Páramo · hoy no has registrado lectura'),
    ).toBeVisible();
    for (const heading of [
      messages.es.home.reading.heading,
      messages.es.home.streak.heading,
      messages.es.home.goal.headingYear.replace('{year}', '2026'),
      monthName('es'),
      messages.es.home.want.heading,
    ]) {
      expect(screen.getByRole('heading', { name: heading, level: 2 })).toBeVisible();
    }
  });

  it('shows an error with Retry, and loads again', async () => {
    let calls = 0;
    mockApi({
      'GET /api/v1/home': () => (++calls === 1 ? problem(500, 'INTERNAL_ERROR') : json(home())),
      'GET /api/v1/me': () => json(baseMe),
    });
    renderWithProviders(<HomeContent />);

    expect(await screen.findByRole('alert')).toHaveTextContent(t.loadErrorTitle);
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.retry }));
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
  });
});
