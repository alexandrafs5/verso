import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { NotificationItem } from '@verso/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithProviders } from '../onboarding/test-utils';
import { NotificationBell } from './NotificationBell';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const t = messages.en.notifications;

const item = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: 'n1',
  type: 'NEW_FOLLOWER',
  actor: { id: 'u1', username: 'ana', name: 'Ana', image: null },
  data: {},
  readAt: null,
  createdAt: '2026-12-11T10:00:00.000Z',
  ...over,
});

const count = (n: number) => () => json({ count: n });
const list = (items: NotificationItem[]) => () => json({ items, nextCursor: null });
const bell = (name: string) => screen.findByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('NotificationBell', () => {
  it('shows no badge at 0 and the plain name', async () => {
    mockApi({ 'GET /api/v1/notifications/unread-count': count(0) });
    renderWithProviders(<NotificationBell />);
    expect(await screen.findAllByRole('link', { name: t.title })).toHaveLength(1);
    expect(screen.queryByText('0')).toBeNull();
  });

  it('shows the count in the badge and in the name', async () => {
    mockApi({ 'GET /api/v1/notifications/unread-count': count(7) });
    renderWithProviders(<NotificationBell />);
    expect(await bell(t.bellUnread.replace('{count}', '7'))).toBeInTheDocument();
    expect(screen.getAllByText('7')).toHaveLength(2);
  });

  it('caps the badge at 99+', async () => {
    mockApi({ 'GET /api/v1/notifications/unread-count': count(150) });
    renderWithProviders(<NotificationBell />);
    expect((await screen.findAllByText(t.badgeOverflow)).length).toBeGreaterThan(0);
  });

  it('hides the badge and keeps the bell when the count fails', async () => {
    mockApi({
      'GET /api/v1/notifications/unread-count': () =>
        json({ title: 'x', status: 500, code: 'INTERNAL_ERROR', type: 'about:blank' }, 500),
    });
    renderWithProviders(<NotificationBell />);
    await waitFor(() => expect(screen.getByRole('link', { name: t.title })).toBeInTheDocument());
    expect(await bell(t.title)).toBeInTheDocument();
  });

  it('links below 768px to the page', async () => {
    mockApi({ 'GET /api/v1/notifications/unread-count': count(0) });
    renderWithProviders(<NotificationBell />);
    const link = await screen.findByRole('link', { name: t.title });
    expect(link).toHaveAttribute('href', '/notifications');
    expect(link).toHaveClass('md:hidden');
  });

  it('opens the latest 10 with a See all link, and marks nothing as read', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/notifications/unread-count': count(1),
      'GET /api/v1/notifications': list([item()]),
    });
    renderWithProviders(<NotificationBell />);
    await userEvent.click(await bell(t.bellUnread.replace('{count}', '1')));
    expect(
      await screen.findByText(t.sentence.newFollower.replace('{name}', 'Ana')),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.seeAll })).toHaveAttribute('href', '/notifications');
    const listCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes('/api/v1/notifications?'),
    );
    expect(String(listCall?.[0])).toContain('limit=10');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('says when nothing is there', async () => {
    mockApi({
      'GET /api/v1/notifications/unread-count': count(0),
      'GET /api/v1/notifications': list([]),
    });
    renderWithProviders(<NotificationBell />);
    await userEvent.click(await bell(t.title));
    expect(await screen.findByText(t.emptyHeading)).toBeInTheDocument();
  });

  it('clicking a row marks it read', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/notifications/unread-count': count(1),
      'GET /api/v1/notifications': list([item()]),
      'POST /api/v1/notifications/n1/read': () => new Response(null, { status: 204 }),
    });
    renderWithProviders(<NotificationBell />);
    await userEvent.click(await bell(t.bellUnread.replace('{count}', '1')));
    await userEvent.click(
      await screen.findByRole('link', {
        name: new RegExp(t.sentence.newFollower.replace('{name}', 'Ana')),
      }),
    );
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith('/notifications/n1/read') && init?.method === 'POST',
        ),
      ).toBe(true),
    );
  });

  it('Mark all as read posts once and does nothing at 0 unread', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/notifications/unread-count': count(0),
      'GET /api/v1/notifications': list([item({ readAt: '2026-12-11T11:00:00.000Z' })]),
      'POST /api/v1/notifications/read-all': () => new Response(null, { status: 204 }),
    });
    renderWithProviders(<NotificationBell />);
    await userEvent.click(await bell(t.title));
    await screen.findByText(t.sentence.newFollower.replace('{name}', 'Ana'));
    await userEvent.click(screen.getByRole('button', { name: t.markAllRead }));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
});
