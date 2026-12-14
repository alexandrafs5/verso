import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { Annotation, LibraryDetail } from '@verso/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  baseMe,
  bodyOf,
  json,
  mockApi,
  problem,
  renderWithProviders,
} from '../onboarding/test-utils';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AnnotationsTab } from './AnnotationsTab';

const t = messages.en.annotations;
const bookId = '0190f0f0-1234-7abc-8def-000000000001';
const path = `/api/v1/library/${bookId}/annotations`;
const at = '2026-05-01T10:00:00.000Z';

const book = {
  userBookId: bookId,
  canAnnotate: true,
  edition: { pageCount: 300 },
  progress: { percentBp: 5000, unit: 'PAGES', style: 'PAGES', currentPage: 150, pageCount: 300 },
} as LibraryDetail;

const state = {
  visibility: 'INHERIT',
  effective: { visibility: 'PRIVATE', source: 'USER' },
  inherited: { visibility: 'PRIVATE', source: 'USER' },
} as const;

const annotation = (overrides: Partial<Annotation> = {}): Annotation => ({
  id: '0190f0f0-1234-7abc-8def-0000000000d1',
  type: 'HIGHLIGHT',
  page: 80,
  percentBp: 2667,
  text: 'A line to keep.',
  createdAt: at,
  updatedAt: at,
  notes: [
    {
      id: '0190f0f0-1234-7abc-8def-0000000000e1',
      body: 'My thought.',
      createdAt: at,
      updatedAt: at,
      ...state,
    },
  ],
  ...state,
  ...overrides,
});

function open(extra: Parameters<typeof mockApi>[0] = {}, canAnnotate = true) {
  const fetchMock = mockApi({
    'GET /api/v1/me': () => json(baseMe),
    [`GET ${path}`]: () => json({ items: [annotation()], nextCursor: null }),
    ...extra,
  });
  renderWithProviders(
    <TooltipProvider>
      <AnnotationsTab book={{ ...book, canAnnotate }} />
    </TooltipProvider>,
  );
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('S8 annotations tab (SPEC 32)', () => {
  it('offers nothing new on a book never started', async () => {
    open({ [`GET ${path}`]: () => json({ items: [], nextCursor: null }) }, false);
    expect(await screen.findByText(t.lockedBody)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.addHighlight })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.addBookmark })).not.toBeInTheDocument();
  });

  it('keeps what exists editable on a book never started', async () => {
    open({}, false);
    expect(await screen.findByRole('button', { name: /edit highlight/i })).toBeVisible();
    expect(screen.queryByRole('button', { name: /add a? ?note/i })).not.toBeInTheDocument();
  });

  it('shows a highlight with its page and notes, and a percent-only bookmark', async () => {
    open({
      [`GET ${path}`]: () =>
        json({
          items: [
            annotation(),
            annotation({
              id: '0190f0f0-1234-7abc-8def-0000000000d2',
              type: 'BOOKMARK',
              page: null,
              percentBp: 4000,
              text: null,
              notes: [],
            }),
          ],
          nextCursor: null,
        }),
    });
    expect(await screen.findByText('A line to keep.')).toBeVisible();
    expect(screen.getByText('p. 80')).toBeVisible();
    expect(screen.getByText('My thought.')).toBeVisible();
    expect(screen.getByText('40%')).toBeVisible();
  });

  it('loads the next page', async () => {
    const later = annotation({ id: '0190f0f0-1234-7abc-8def-0000000000d3', text: 'Later.' });
    open({
      [`GET ${path}`]: (_init, url) =>
        json(
          url.includes('cursor=next')
            ? { items: [later], nextCursor: null }
            : { items: [annotation()], nextCursor: 'next' },
        ),
    });
    await userEvent.click(await screen.findByRole('button', { name: t.loadMore }));
    expect(await screen.findByText('Later.')).toBeVisible();
  });

  it('shows the empty state', async () => {
    open({ [`GET ${path}`]: () => json({ items: [], nextCursor: null }) });
    expect(await screen.findByRole('heading', { name: t.empty })).toBeVisible();
  });

  it('shows an error with Retry', async () => {
    open({ [`GET ${path}`]: () => problem(500, 'INTERNAL_ERROR') });
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errorBody);
    expect(screen.getByRole('button', { name: messages.en.bookDetail.retry })).toBeVisible();
  });

  const created = () => json(annotation(), 201);
  const bodiesOf = (mock: ReturnType<typeof open>, method: string) =>
    mock.mock.calls.filter(([, init]) => init?.method === method).map(([, init]) => bodyOf(init));

  it('adds a highlight on the current page', async () => {
    const mock = open({ [`POST ${path}`]: created });
    await userEvent.click(await screen.findByRole('button', { name: t.addHighlight }));
    const dialog = await screen.findByRole('dialog', { name: t.form.addHighlightTitle });
    expect(within(dialog).getByLabelText('Page (of 300)')).toHaveValue('150');
    await userEvent.type(within(dialog).getByLabelText(t.form.text), ' Kept. ');
    await userEvent.click(within(dialog).getByRole('button', { name: t.form.save }));

    await waitFor(() =>
      expect(bodiesOf(mock, 'POST')).toEqual([{ type: 'HIGHLIGHT', text: 'Kept.', page: 150 }]),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the typed text and says why when a save fails', async () => {
    open({ [`POST ${path}`]: () => problem(500, 'INTERNAL_ERROR') });
    await userEvent.click(await screen.findByRole('button', { name: t.addHighlight }));
    await userEvent.type(screen.getByLabelText(t.form.text), 'Kept.');
    await userEvent.click(screen.getByRole('button', { name: t.form.save }));

    expect(await screen.findByRole('alert')).toHaveTextContent(t.form.error);
    expect(screen.getByLabelText(t.form.text)).toHaveValue('Kept.');
  });

  it('edits a highlight and sends only what changed', async () => {
    const mock = open({
      'PATCH /api/v1/annotations/*': () => json(annotation()),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Edit highlight: p. 80' }));
    const text = screen.getByLabelText(t.form.text);
    await userEvent.clear(text);
    await userEvent.type(text, 'Better.');
    await userEvent.click(screen.getByRole('button', { name: t.form.save }));
    await waitFor(() => expect(bodiesOf(mock, 'PATCH')).toEqual([{ text: 'Better.' }]));
  });

  it('adds a note', async () => {
    const mock = open({ 'POST /api/v1/annotations/*': created });
    await userEvent.click(await screen.findByRole('button', { name: 'Add note: p. 80' }));
    await userEvent.type(screen.getByLabelText(t.form.note), 'Why.');
    await userEvent.click(screen.getByRole('button', { name: t.form.save }));
    await waitFor(() => expect(bodiesOf(mock, 'POST')).toEqual([{ body: 'Why.' }]));
  });

  it('asks before it deletes a note', async () => {
    const mock = open({ 'DELETE /api/v1/notes/*': () => new Response(null, { status: 204 }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete note 1: p. 80' }));
    const dialog = await screen.findByRole('dialog', { name: t.deleteDialog.noteTitle });
    expect(mock.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: t.deleteDialog.confirm }));
    await waitFor(() =>
      expect(mock.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(1),
    );
  });

  it('opens a lock at once and sends the new value', async () => {
    const mock = open({ 'PATCH /api/v1/annotations/*': () => new Promise<Response>(() => {}) });
    const [lock] = await screen.findAllByRole('button', { name: /^Private/ });
    await userEvent.click(lock as HTMLElement);

    expect(await screen.findAllByRole('button', { name: /^Public/ })).toHaveLength(2);
    expect(bodiesOf(mock, 'PATCH')).toEqual([{ visibility: 'PUBLIC' }]);
  });

  it('puts the lock back when the change fails', async () => {
    open({ 'PATCH /api/v1/notes/*': () => problem(500, 'INTERNAL_ERROR') });
    const locks = await screen.findAllByRole('button', { name: /^Private/ });
    await userEvent.click(locks[1] as HTMLElement);

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /^Private/ })).toHaveLength(2),
    );
  });
});
