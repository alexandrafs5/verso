import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { AdminManualBookDetail } from '@verso/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bodyOf, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { AdminBookPage } from './AdminBookPage';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: { user: { role: 'ADMIN' } }, isPending: false, error: null }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace, back: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const t = messages.en.admin;
const book: AdminManualBookDetail = {
  workRef: 'w1',
  title: 'Mi libro',
  authors: ['Ana Ruiz'],
  coverUrl: null,
  creator: { id: 'u1', username: 'ana', name: 'Ana' },
  createdAt: '2026-12-10T10:00:00.000Z',
  userCount: 2,
  reviewStatus: 'PENDING',
  description: 'A synopsis.',
  firstPublishYear: 2001,
  editionRef: 'e1',
  isbn13: null,
  publisher: 'Small Press',
  pageCount: 210,
  language: 'es',
  genres: ['fantasy'],
  series: { name: 'Saga', position: 2 },
};
const result = (ref: string, title: string) => ({
  ref,
  title,
  authors: [{ ref: 'ol:OL1A', name: 'Ana Ruiz' }],
  firstPublishYear: 2001,
  coverUrl: null,
  editionCount: 3,
  libraryStatus: null,
});
const search = () =>
  json({ items: [result('ol:OL1W', 'Target book')], moreMatches: [], nextCursor: null });
const noContent = () => new Response(null, { status: 204 });

beforeEach(() => {
  toasts.error.mockClear();
  toasts.success.mockClear();
  nav.replace.mockClear();
});

async function pickTarget() {
  await userEvent.type(await screen.findByLabelText(t.merge.searchLabel), 'target');
  await userEvent.click(await screen.findByRole('radio'));
}

describe('AdminBookPage', () => {
  it('shows the book data, the merge search and the three actions', async () => {
    mockApi({ 'GET /api/v1/admin/manual-books/w1': () => json(book) });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    expect(await screen.findByRole('heading', { name: 'Mi libro' })).toBeInTheDocument();
    expect(screen.getByText('Small Press')).toBeInTheDocument();
    expect(screen.getByText('Saga, no. 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.approve })).toBeEnabled();
    expect(screen.getByRole('button', { name: t.actions.reject })).toBeEnabled();
    expect(screen.getByRole('button', { name: t.actions.merge })).toBeDisabled();
  });

  it('shows a skeleton status while loading and not-found for a missing book', async () => {
    mockApi({ 'GET /api/v1/admin/manual-books/w1': () => new Promise<Response>(() => {}) });
    const first = renderWithProviders(<AdminBookPage workRef="w1" />);
    expect(screen.getByText(t.detail.loading)).toBeInTheDocument();
    first.unmount();

    mockApi({ 'GET /api/v1/admin/manual-books/w1': () => problem(404, 'CATALOG_NOT_FOUND') });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    expect(await screen.findByText(t.detail.notFoundTitle)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.detail.backToQueue })).toHaveAttribute(
      'href',
      '/admin',
    );
  });

  it('shows an error with Retry on a failed load', async () => {
    let fail = true;
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () =>
        fail ? problem(500, 'INTERNAL_ERROR') : json(book),
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    expect(await screen.findByText(t.detail.errorTitle)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.retry }));
    expect(await screen.findByRole('heading', { name: 'Mi libro' })).toBeInTheDocument();
  });

  it('approves after a confirmation and goes back to the queue', async () => {
    const approve = vi.fn(noContent);
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () => json(book),
      'POST /api/v1/admin/manual-books/w1/approve': approve,
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    await userEvent.click(await screen.findByRole('button', { name: t.actions.approve }));
    expect(approve).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: t.confirm.approveConfirm }));
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.toast.approved));
    expect(nav.replace).toHaveBeenCalledWith('/admin');
  });

  it('rejects after a confirmation', async () => {
    const reject = vi.fn(noContent);
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () => json(book),
      'POST /api/v1/admin/manual-books/w1/reject': reject,
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    await userEvent.click(await screen.findByRole('button', { name: t.actions.reject }));
    await userEvent.click(await screen.findByRole('button', { name: t.confirm.rejectConfirm }));
    await waitFor(() => expect(reject).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.toast.rejected));
  });

  it('merges into the chosen result; the dialog names the target and the reader count', async () => {
    const merge = vi.fn((init: RequestInit | undefined) => {
      expect(bodyOf(init)).toEqual({ targetWorkRef: 'ol:OL1W' });
      return json({ targetWorkRef: 'w9', movedUsers: 2 });
    });
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () => json(book),
      'GET /api/v1/search/books': search,
      'POST /api/v1/admin/manual-books/w1/merge': merge,
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    await pickTarget();
    await userEvent.click(screen.getByRole('button', { name: t.actions.merge }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Target book');
    expect(dialog).toHaveTextContent('2 readers');
    await userEvent.click(screen.getByRole('button', { name: t.confirm.mergeConfirm }));
    await waitFor(() => expect(merge).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(t.toast.merged));
  });

  it('sends one request on a double click', async () => {
    const approve = vi.fn(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(noContent()), 30)),
    );
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () => json(book),
      'POST /api/v1/admin/manual-books/w1/approve': approve,
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    await userEvent.click(await screen.findByRole('button', { name: t.actions.approve }));
    const confirm = await screen.findByRole('button', { name: t.confirm.approveConfirm });
    await userEvent.dblClick(confirm);
    await waitFor(() => expect(toasts.success).toHaveBeenCalled());
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('says the book was already reviewed on a 409 and goes back to the queue', async () => {
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () => json(book),
      'POST /api/v1/admin/manual-books/w1/approve': () => problem(409, 'REVIEW_NOT_PENDING'),
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    await userEvent.click(await screen.findByRole('button', { name: t.actions.approve }));
    await userEvent.click(await screen.findByRole('button', { name: t.confirm.approveConfirm }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.errors.alreadyReviewed));
    expect(nav.replace).toHaveBeenCalledWith('/admin');
  });

  it('keeps the page and offers another try on a failed action', async () => {
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () => json(book),
      'POST /api/v1/admin/manual-books/w1/reject': () => problem(500, 'INTERNAL_ERROR'),
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    await userEvent.click(await screen.findByRole('button', { name: t.actions.reject }));
    await userEvent.click(await screen.findByRole('button', { name: t.confirm.rejectConfirm }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.errors.actionFailed));
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: t.actions.reject })).toBeEnabled();
  });

  it('hides the decisions of a rejected book', async () => {
    mockApi({
      'GET /api/v1/admin/manual-books/w1': () => json({ ...book, reviewStatus: 'REJECTED' }),
    });
    renderWithProviders(<AdminBookPage workRef="w1" />);
    expect(await screen.findByText(t.detail.rejected)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.approve })).toBeNull();
  });
});
