import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { LibraryItem, LibraryResponse, ProgressStyle } from '@verso/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryPage } from '../library/LibraryPage';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.logProgress;
const id = '0190f0f0-1234-7abc-8def-000000000001';

type Setup = {
  status?: LibraryItem['status'];
  style?: ProgressStyle;
  pageCount?: number | null;
  currentPage?: number | null;
  percentBp?: number;
  rating?: number;
};

const sessionWrite = (suggestFinish: boolean) => ({
  session: {
    id: '0190f0f0-1234-7abc-8def-000000000009',
    readingNumber: 1,
    localDate: '2026-12-09',
    fromPage: 150,
    toPage: 182,
    fromPercentBp: 5000,
    toPercentBp: 6067,
    pagesRead: 32,
  },
  reading: { number: 1, percentBp: 6067, currentPage: 182, pageCount: 300 },
  suggestFinish,
  streak: {
    current: 1,
    longest: 1,
    last7: Array.from({ length: 7 }, (_, n) => ({ date: `2026-12-0${n + 1}`, read: n === 6 })),
  },
});

function open(
  setup: Setup = {},
  answers: {
    log?: () => Response;
    finish?: () => Response;
    style?: () => Response;
  } = {},
) {
  const store = { style: setup.style ?? 'PAGES', status: setup.status ?? 'READING' };
  const item = (): LibraryItem => ({
    userBookId: id,
    status: store.status,
    readCount: 0,
    editionRef: 'ol:OL1M',
    workRef: '0190f0f0-1234-7abc-8def-000000000101',
    title: 'Book 1',
    authors: ['Juan Rulfo'],
    coverUrl: null,
    rating: setup.rating ?? null,
    hiddenFromProfile: false,
    addedAt: '2026-03-04T05:06:07.000Z',
    finishedOn: null,
    progress:
      store.status === 'READING'
        ? {
            percentBp: setup.percentBp ?? 5000,
            unit: store.style === 'PAGES' && setup.pageCount !== null ? 'PAGES' : 'PERCENT',
            style: store.style,
            currentPage: setup.currentPage === undefined ? 150 : setup.currentPage,
            pageCount: setup.pageCount === undefined ? 300 : setup.pageCount,
          }
        : null,
    tags: [],
  });
  const status = () => ({
    userBookId: id,
    status: store.status,
    readCount: store.status === 'READ' ? 1 : 0,
    editionRef: 'ol:OL1M',
  });
  const fetchMock = mockApi({
    'GET /api/v1/library': () => {
      const response: LibraryResponse = {
        items: [item()],
        nextCursor: null,
        counts: { ALL: 1, READING: 1, READ: 0, WANT_TO_READ: 0, ABANDONED: 0 },
        total: 1,
        tags: [],
      };
      return json(response);
    },
    'GET /api/v1/me': () => json(baseMe),
    [`PATCH /api/v1/library/${id}`]: (init) => {
      if (answers.style) return answers.style();
      store.style = (bodyOf(init) as { progressStyle: ProgressStyle }).progressStyle;
      return json(status());
    },
    [`POST /api/v1/library/${id}/sessions`]: () =>
      answers.log ? answers.log() : json(sessionWrite(false), 201),
    [`POST /api/v1/library/${id}/finish`]: () => {
      if (answers.finish) return answers.finish();
      store.status = 'READ';
      return json(status());
    },
  });
  renderWithProviders(<LibraryPage />);
  const calls = (method: string, suffix = '') =>
    fetchMock.mock.calls.filter(
      ([url, init]) =>
        (init?.method ?? 'GET') === method &&
        String(url).endsWith(`/api/v1/library/${id}${suffix}`),
    );
  return { calls };
}

const more = () =>
  screen.findByRole('button', {
    name: messages.en.libraryPage.more.replace('{title}', 'Book 1'),
  });

const openModal = async () => {
  await userEvent.click(await more());
  await userEvent.click(screen.getByRole('menuitem', { name: t.action }));
  return screen.findByRole('dialog', { name: t.title });
};

const save = () =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.save }));

// jsdom lacks what Radix calls.
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

beforeEach(() => {
  toasts.error.mockReset();
  toasts.success.mockReset();
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('Log progress modal (SPEC 27)', () => {
  it('is offered for a book being read only', async () => {
    open({ status: 'WANT_TO_READ' });
    await userEvent.click(await more());
    expect(screen.queryByRole('menuitem', { name: t.action })).not.toBeInTheDocument();
  });

  it('starts on the saved style: pages, then percent', async () => {
    open({ style: 'PAGES' });
    await openModal();
    expect(screen.getByLabelText(t.pageField.replace('{total}', '300'))).toBeVisible();
    expect(screen.getByRole('radio', { name: t.pages })).toBeChecked();
  });

  it('starts on percent when the book was saved on percent', async () => {
    open({ style: 'PERCENT' });
    await openModal();
    expect(screen.getByLabelText(t.percentField)).toBeVisible();
    expect(screen.getByRole('radio', { name: t.percent })).toBeChecked();
  });

  it('hides the toggle and uses percent for a book without a page count', async () => {
    open({ pageCount: null, currentPage: null });
    await openModal();
    expect(screen.getByLabelText(t.percentField)).toBeVisible();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('saves a page, shows the helper and closes with a toast', async () => {
    const page = open();
    await openModal();

    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '182');
    expect(screen.getByText('+32 pages since your last session')).toBeVisible();
    await save();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bodyOf(page.calls('POST', '/sessions')[0]?.[1])).toEqual({ page: 182 });
    expect(toasts.success).toHaveBeenCalledWith(t.saved);
  });

  it('shows 0 for a position below the last one', async () => {
    open();
    await openModal();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '100');
    expect(screen.getByText('No new pages since your last session')).toBeVisible();
  });

  it('sends whole percent as basis points', async () => {
    const page = open({ style: 'PERCENT' });
    await openModal();

    await userEvent.type(screen.getByLabelText(t.percentField), '25');
    await save();

    await waitFor(() => expect(page.calls('POST', '/sessions')).toHaveLength(1));
    expect(bodyOf(page.calls('POST', '/sessions')[0]?.[1])).toEqual({ percentBp: 2500 });
  });

  it('saves the choice for this book when the toggle is switched, and reopens on it', async () => {
    const page = open({ style: 'PAGES' });
    await openModal();

    await userEvent.click(screen.getByRole('radio', { name: t.percent }));

    await waitFor(() => expect(page.calls('PATCH')).toHaveLength(1));
    expect(bodyOf(page.calls('PATCH')[0]?.[1])).toEqual({ progressStyle: 'PERCENT' });
    expect(screen.getByLabelText(t.percentField)).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: messages.en.common.close }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await openModal();
    expect(screen.getByRole('radio', { name: t.percent })).toBeChecked();
  });

  it('shows field errors and sends nothing', async () => {
    const page = open();
    await openModal();

    await save();
    expect(await screen.findByText(t.errors.valueRequired)).toBeVisible();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '301');
    await save();
    expect(await screen.findByText(t.errors.valueTooHigh)).toBeVisible();
    expect(page.calls('POST', '/sessions')).toHaveLength(0);
  });

  it('keeps the modal open on an error and saves on the next try', async () => {
    let fail = true;
    open(
      {},
      {
        log: () => {
          if (!fail) return json(sessionWrite(false), 201);
          fail = false;
          return problem(500, 'INTERNAL_ERROR');
        },
      },
    );
    await openModal();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '182');

    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.generic);
    expect(screen.getByRole('dialog')).toBeVisible();

    await save();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toasts.success).toHaveBeenCalledWith(t.saved);
  });

  it('asks "Did you finish it?" at the last page and finishes on Yes', async () => {
    const page = open({}, { log: () => json(sessionWrite(true), 201) });
    await openModal();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '300');
    await save();

    const finish = await screen.findByRole('dialog', { name: t.finishTitle });
    await userEvent.click(within(finish).getByRole('button', { name: t.finishYes }));

    expect(await screen.findByTestId('finish-shimmer')).toBeInTheDocument();
    expect(page.calls('POST', '/finish')).toHaveLength(1);
    expect(toasts.success).toHaveBeenCalledWith(t.finished);
  });

  describe('rating step of the finish dialog (SPEC 28)', () => {
    const finishAndRate = async () => {
      const page = open(
        {},
        {
          log: () => json(sessionWrite(true), 201),
          style: () =>
            json({ userBookId: id, status: 'READ', readCount: 1, editionRef: 'ol:OL1M' }),
        },
      );
      await openModal();
      await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '300');
      await save();
      const finish = await screen.findByRole('dialog', { name: t.finishTitle });
      await userEvent.click(within(finish).getByRole('button', { name: t.finishYes }));
      await screen.findByText(t.rateTitle);
      return page;
    };

    it('asks for an optional rating and skips it', async () => {
      const page = await finishAndRate();
      await userEvent.click(screen.getByRole('button', { name: t.rateSkip }));
      await userEvent.click(screen.getByRole('button', { name: t.reviewLater }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(page.calls('PATCH')).toHaveLength(0);
    });

    it('saves the rating', async () => {
      const page = await finishAndRate();
      const slider = screen.getByRole('slider', { name: messages.en.rating.slider });
      slider.focus();
      fireEvent.keyDown(slider, { key: 'ArrowRight' });
      await userEvent.click(screen.getByRole('button', { name: t.rateSave }));
      await waitFor(() => expect(page.calls('PATCH')).toHaveLength(1));
      expect(bodyOf(page.calls('PATCH')[0]?.[1])).toEqual({ rating: 10 });
      expect(await screen.findByRole('button', { name: t.writeReview })).toBeVisible();
    });

    it('opens the review editor of the book (SPEC 34)', async () => {
      await finishAndRate();
      await userEvent.click(screen.getByRole('button', { name: t.rateSkip }));
      await userEvent.click(screen.getByRole('button', { name: t.writeReview }));
      expect(push).toHaveBeenCalledWith(`/library/${id}?tab=review&write=1`);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });
  });

  it('offers only the review for a book that already has a rating (SPEC 34)', async () => {
    open(
      { rating: 70 },
      {
        log: () => json(sessionWrite(true), 201),
        style: () => json({ userBookId: id, status: 'READ', readCount: 1, editionRef: 'ol:OL1M' }),
      },
    );
    await openModal();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '300');
    await save();
    const finish = await screen.findByRole('dialog', { name: t.finishTitle });
    await userEvent.click(within(finish).getByRole('button', { name: t.finishYes }));
    expect(await screen.findByRole('button', { name: t.writeReview })).toBeVisible();
    expect(screen.queryByText(t.rateTitle)).not.toBeInTheDocument();
  });

  it('leaves the book in Reading on "Not yet"', async () => {
    const page = open({}, { log: () => json(sessionWrite(true), 201) });
    await openModal();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '300');
    await save();

    const finish = await screen.findByRole('dialog', { name: t.finishTitle });
    await userEvent.click(within(finish).getByRole('button', { name: t.finishNo }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(page.calls('POST', '/finish')).toHaveLength(0);
  });

  it('checks a percentage against 100 after the toggle is switched', async () => {
    const page = open();
    await openModal();
    await userEvent.click(screen.getByRole('radio', { name: t.percent }));
    await userEvent.type(screen.getByLabelText(t.percentField), '150');
    await save();
    expect(await screen.findByText(t.errors.valueTooHigh)).toBeVisible();
    expect(page.calls('POST', '/sessions')).toHaveLength(0);
  });

  it('shows the percent helper in whole points', async () => {
    open({ style: 'PERCENT' });
    await openModal();
    await userEvent.type(screen.getByLabelText(t.percentField), '60');
    expect(screen.getByText('+10 points since your last session')).toBeVisible();
  });

  it('says the book is no longer being read on NO_OPEN_READING', async () => {
    open({}, { log: () => problem(409, 'NO_OPEN_READING') });
    await openModal();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '182');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.noOpenReading);
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('keeps the finish dialog open when finishing fails', async () => {
    const page = open(
      {},
      { log: () => json(sessionWrite(true), 201), finish: () => problem(500, 'INTERNAL_ERROR') },
    );
    await openModal();
    await userEvent.type(screen.getByLabelText(t.pageField.replace('{total}', '300')), '300');
    await save();
    const finish = await screen.findByRole('dialog', { name: t.finishTitle });
    await userEvent.click(within(finish).getByRole('button', { name: t.finishYes }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.errors.finish));
    expect(screen.getByRole('dialog', { name: t.finishTitle })).toBeVisible();
    expect(page.calls('POST', '/finish')).toHaveLength(1);
  });

  it('puts the toggle back when saving the choice fails', async () => {
    open({}, { style: () => problem(500, 'INTERNAL_ERROR') });
    await openModal();
    await userEvent.click(screen.getByRole('radio', { name: t.percent }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.errors.style));
    expect(screen.getByRole('radio', { name: t.pages })).toBeChecked();
  });

  it('offers the button on a list row for a book being read only', async () => {
    open();
    await userEvent.click(
      await screen.findByRole('button', { name: messages.en.libraryPage.list }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: t.actionFor.replace('{title}', 'Book 1') }),
    );
    expect(await screen.findByRole('dialog', { name: t.title })).toBeVisible();
  });
});

describe('annotation actions of the modal (SPEC 32)', () => {
  const a = messages.en.annotations;

  it('opens the highlight form on the typed page', async () => {
    open();
    const modal = await openModal();
    await userEvent.type(
      within(modal).getByRole('textbox', { name: t.pageField.replace('{total}', '300') }),
      '200',
    );
    await userEvent.click(within(modal).getByRole('button', { name: a.addHighlight }));

    const form = await screen.findByRole('dialog', { name: a.form.addHighlightTitle });
    expect(within(form).getByLabelText('Page (of 300)')).toHaveValue('200');
    expect(screen.queryByRole('dialog', { name: t.title })).not.toBeInTheDocument();
  });

  it('opens the bookmark form on the current page when nothing is typed', async () => {
    open();
    const modal = await openModal();
    await userEvent.click(within(modal).getByRole('button', { name: a.addBookmark }));

    const form = await screen.findByRole('dialog', { name: a.form.addBookmarkTitle });
    expect(within(form).getByLabelText('Page (of 300)')).toHaveValue('150');
    expect(within(form).queryByLabelText(a.form.text)).not.toBeInTheDocument();
  });
});
