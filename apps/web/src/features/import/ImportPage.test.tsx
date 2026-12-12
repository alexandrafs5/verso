import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { ImportJobDto, ImportReviewItem } from '@verso/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodyOf, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { searchTitle } from './FindBookDialog';
import { ImportPage } from './ImportPage';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

// jsdom lacks what Radix calls.
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

const t = messages.en.importPage;
const JOB = '0190f0f0-1234-7abc-8def-000000000001';

const job = (over: Partial<ImportJobDto> = {}): ImportJobDto => ({
  id: JOB,
  source: 'GOODREADS',
  status: 'AWAITING_MAPPING',
  totalRows: 3,
  processedRows: 0,
  importedCount: 0,
  needsReviewCount: 0,
  skippedCount: 0,
  error: null,
  finishedAt: null,
  createdAt: '2026-12-12T00:00:00.000Z',
  reviewExpired: false,
  shelves: [
    {
      key: 'read',
      name: 'read',
      count: 2,
      exclusive: true,
      target: { kind: 'STATUS', status: 'READ' },
    },
    { key: 'cozy', name: 'cozy', count: 1, exclusive: false, target: { kind: 'TAG' } },
  ],
  ...over,
});

const row = (n: number, over: Partial<ImportReviewItem> = {}): ImportReviewItem => ({
  id: `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`,
  title: `Book ${n}`,
  author: 'Juan Rulfo',
  isbn: null,
  shelf: 'read',
  reason: 'NO_MATCH',
  ...over,
});

const latest = (value: ImportJobDto | null) => () => json({ job: value });
const csv = (name = 'library.csv') =>
  new File(['Title,Author,Exclusive Shelf'], name, { type: 'text/csv' });
const open = () => renderWithProviders(<ImportPage />);
const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

afterEach(() => {
  vi.unstubAllGlobals();
  toasts.error.mockClear();
  toasts.success.mockClear();
});

describe('ImportPage', () => {
  it('uploads a CSV as form data and moves to the mapping step', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/imports/latest': latest(null),
      'POST /api/v1/imports/goodreads': () => json(job(), 201),
    });
    const ui = userEvent.setup();
    open();
    expect(await heading(t.headings.upload)).toBeInTheDocument();

    await ui.upload(screen.getByLabelText(new RegExp(t.upload.drop)), csv());

    expect(await heading(t.headings.mapping)).toBeInTheDocument();
    const upload = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/goodreads'));
    expect(upload?.[1]?.body).toBeInstanceOf(FormData);
    expect(upload?.[1]?.headers).not.toHaveProperty('Content-Type');
  });

  it('refuses a file that is not a CSV without sending it, and shows the API refusal', async () => {
    mockApi({
      'GET /api/v1/imports/latest': latest(null),
      'POST /api/v1/imports/goodreads': () => problem(400, 'IMPORT_FILE_INVALID'),
    });
    const ui = userEvent.setup({ applyAccept: false });
    open();
    await heading(t.headings.upload);
    const input = screen.getByLabelText(new RegExp(t.upload.drop));

    await ui.upload(input, csv('books.xlsx'));
    expect(screen.getByRole('alert')).toHaveTextContent(t.upload.notCsv);

    await ui.upload(input, csv());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(t.upload.invalid));
  });

  it('saves the chosen tag color with the mapping and shows progress', async () => {
    let sent: unknown;
    mockApi({
      'GET /api/v1/imports/latest': latest(job()),
      [`PUT /api/v1/imports/${JOB}/mapping`]: (init) => {
        sent = bodyOf(init);
        return json(job({ status: 'QUEUED' }));
      },
    });
    const ui = userEvent.setup();
    open();
    await heading(t.headings.mapping);

    await ui.click(screen.getByRole('radio', { name: messages.en.tagsPage.colors.WINE }));
    await ui.click(screen.getByRole('button', { name: t.mapping.start }));

    expect(await heading(t.headings.progress)).toHaveFocus();
    expect(sent).toEqual({
      mapping: {
        read: { kind: 'STATUS', status: 'READ' },
        cozy: { kind: 'TAG', color: 'WINE' },
      },
    });
    expect(screen.getByText(t.progress.leave)).toBeInTheDocument();
  });

  it('removes a kept row, updates the figures and says so', async () => {
    const rows = [row(1), row(2, { reason: 'PROVIDER_UNAVAILABLE' })];
    const done = job({ status: 'COMPLETED', needsReviewCount: 2, importedCount: 1 });
    mockApi({
      'GET /api/v1/imports/latest': latest(done),
      [`GET /api/v1/imports/${JOB}/items`]: () => json({ items: rows, nextCursor: null }),
      [`POST /api/v1/imports/${JOB}/items/${row(1).id}/resolve`]: () => {
        rows.shift();
        return json({
          outcome: 'ADDED',
          job: { ...done, needsReviewCount: 1, importedCount: 2 },
        });
      },
    });
    const ui = userEvent.setup();
    open();

    expect(await screen.findByText(t.review.unavailable)).toBeInTheDocument();
    await ui.click(screen.getByRole('button', { name: 'Keep as manual book: Book 1' }));

    await waitFor(() => expect(screen.queryByText('Book 1')).not.toBeInTheDocument());
    expect(toasts.success).toHaveBeenCalledWith(t.review.kept);
    expect(screen.getByText(t.summary.imported).parentElement).toHaveTextContent('2');
  });

  it('keeps the row and tells when resolving fails', async () => {
    mockApi({
      'GET /api/v1/imports/latest': latest(job({ status: 'COMPLETED', needsReviewCount: 1 })),
      [`GET /api/v1/imports/${JOB}/items`]: () => json({ items: [row(1)], nextCursor: null }),
      [`POST /api/v1/imports/${JOB}/items/${row(1).id}/resolve`]: () =>
        problem(500, 'INTERNAL_ERROR'),
    });
    const ui = userEvent.setup();
    open();

    await ui.click(await screen.findByRole('button', { name: 'Keep as manual book: Book 1' }));

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.review.failed));
    expect(screen.getByText('Book 1')).toBeInTheDocument();
  });

  it('gives the focus back when the dialog closes, and offers the folded matches', async () => {
    const work = (ref: string, title: string) => ({
      ref,
      title,
      authors: [],
      coverUrl: null,
      firstPublishYear: null,
      editionCount: 1,
      libraryStatus: null,
    });
    mockApi({
      'GET /api/v1/imports/latest': latest(job({ status: 'COMPLETED', needsReviewCount: 1 })),
      [`GET /api/v1/imports/${JOB}/items`]: () => json({ items: [row(1)], nextCursor: null }),
      'GET /api/v1/search/books': () =>
        json({
          items: [work('ol:OL1W', 'Popular')],
          moreMatches: [work('ol:OL2W', 'Obscure')],
          nextCursor: null,
        }),
    });
    const ui = userEvent.setup();
    open();
    const find = await screen.findByRole('button', { name: 'Find the right book: Book 1' });

    await ui.click(find);
    expect(await screen.findByRole('radio', { name: /Obscure/ })).toBeInTheDocument();
    await ui.keyboard('{Escape}');

    await waitFor(() => expect(find).toHaveFocus());
  });

  it('shows the running job when the mapping was already confirmed elsewhere', async () => {
    let current = job();
    mockApi({
      'GET /api/v1/imports/latest': () => json({ job: current }),
      [`PUT /api/v1/imports/${JOB}/mapping`]: () => {
        current = job({ status: 'RUNNING' });
        return problem(409, 'IMPORT_NOT_AWAITING_MAPPING');
      },
    });
    const ui = userEvent.setup();
    open();
    await heading(t.headings.mapping);

    await ui.click(screen.getByRole('button', { name: t.mapping.start }));

    expect(await heading(t.headings.progress)).toBeInTheDocument();
  });

  it('says when everything matched, and when the list expired', async () => {
    mockApi({
      'GET /api/v1/imports/latest': latest(job({ status: 'COMPLETED' })),
      [`GET /api/v1/imports/${JOB}/items`]: () => json({ items: [], nextCursor: null }),
    });
    const view = open();
    expect(await screen.findByText(t.summary.matched)).toBeInTheDocument();
    view.unmount();

    mockApi({
      'GET /api/v1/imports/latest': latest(job({ status: 'COMPLETED', reviewExpired: true })),
    });
    open();
    expect(await screen.findByText(t.summary.expired)).toBeInTheDocument();
  });

  it('offers a new upload after a failed job, and retries a failed load', async () => {
    let fails = true;
    mockApi({
      'GET /api/v1/imports/latest': () =>
        fails ? problem(500, 'INTERNAL_ERROR') : json({ job: job({ status: 'FAILED' }) }),
    });
    const ui = userEvent.setup();
    open();
    expect(await screen.findByText(t.errorHeading)).toBeInTheDocument();

    fails = false;
    await ui.click(screen.getByRole('button', { name: messages.en.common.retry }));

    expect(await heading(t.headings.upload)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(t.upload.lastFailed);
  });
});

describe('searchTitle', () => {
  it('drops the series tail only', () => {
    expect(searchTitle('Dune (Dune, #1)')).toBe('Dune');
    expect(searchTitle('Ficciones (Spanish Edition)')).toBe('Ficciones (Spanish Edition)');
  });
});
