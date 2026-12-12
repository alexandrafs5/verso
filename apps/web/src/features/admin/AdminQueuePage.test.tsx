import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { AdminManualBookItem } from '@verso/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithProviders } from '../onboarding/test-utils';
import { AdminQueuePage } from './AdminQueuePage';

const session = vi.hoisted(() => ({
  value: { data: { user: { role: 'ADMIN' } }, isPending: false, error: null, refetch: vi.fn() },
}));
vi.mock('@/lib/auth-client', () => ({ useSession: () => session.value }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const t = messages.en.admin;
const item = (n: number): AdminManualBookItem => ({
  workRef: `w${n}`,
  title: `Book ${n}`,
  authors: [`Author ${n}`],
  coverUrl: null,
  creator: { id: 'u1', username: 'ana', name: 'Ana' },
  createdAt: '2026-12-10T10:00:00.000Z',
  userCount: n,
});

beforeEach(() => {
  session.value = {
    data: { user: { role: 'ADMIN' } },
    isPending: false,
    error: null,
    refetch: vi.fn(),
  };
});

describe('AdminQueuePage', () => {
  it('lists each pending book with creator, count and a link to the detail', async () => {
    mockApi({
      'GET /api/v1/admin/manual-books': () => json({ items: [item(1), item(2)] }),
    });
    renderWithProviders(<AdminQueuePage />);
    expect(await screen.findByRole('link', { name: /Review “Book 1”/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Review “Book 2”/ })).toBeInTheDocument();
    expect(screen.getAllByText(/Added by ana/)).toHaveLength(2);
    expect(screen.getByText(/1 reader has it/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Review “Book 1”/ })).toHaveAttribute(
      'href',
      '/admin/manual-books/w1',
    );
  });

  it('shows a skeleton status while loading', () => {
    mockApi({ 'GET /api/v1/admin/manual-books': () => new Promise<Response>(() => {}) });
    renderWithProviders(<AdminQueuePage />);
    expect(screen.getByText(t.loading)).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    mockApi({ 'GET /api/v1/admin/manual-books': () => json({ items: [] }) });
    renderWithProviders(<AdminQueuePage />);
    expect(await screen.findByText(t.emptyTitle)).toBeInTheDocument();
  });

  it('shows an error and loads again on Retry', async () => {
    let fail = true;
    mockApi({
      'GET /api/v1/admin/manual-books': () =>
        fail
          ? json({ title: 'x', status: 500, code: 'INTERNAL_ERROR', type: 'about:blank' }, 500)
          : json({ items: [item(1)] }),
    });
    renderWithProviders(<AdminQueuePage />);
    expect(await screen.findByText(t.errorTitle)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.retry }));
    expect(await screen.findByRole('link', { name: /Review “Book 1”/ })).toBeInTheDocument();
  });

  it('shows the not-found page to a normal user and sends no request', () => {
    session.value = { ...session.value, data: { user: { role: 'USER' } } };
    const fetchSpy = mockApi({});
    expect(() => renderWithProviders(<AdminQueuePage />)).toThrow('NEXT_NOT_FOUND');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
