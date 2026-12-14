import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { NotificationItem } from '@verso/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithProviders } from '../onboarding/test-utils';
import { NotificationsPage } from './NotificationsPage';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));

const t = messages.en.notifications;
const actor = (n: number) => ({
  id: `u${n}`,
  username: `reader${n}`,
  name: `Reader ${n}`,
  image: null,
});
const row = (n: number, over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: `n${n}`,
  type: 'NEW_FOLLOWER',
  actor: actor(n),
  data: {},
  readAt: null,
  createdAt: '2026-12-11T10:00:00.000Z',
  ...over,
});
const request = (n: number): NotificationItem =>
  row(n, { type: 'FOLLOW_REQUEST', data: { requestId: `r${n}` } });
const label = (template: string, name: string) => template.replace('{name}', name);

beforeEach(() => toasts.error.mockClear());

describe('NotificationsPage', () => {
  it('shows how long ago a row arrived, against an explicit now', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 0 }),
      'GET /api/v1/notifications': () =>
        json({ items: [row(1, { createdAt: twoHoursAgo })], nextCursor: null }),
    });
    renderWithProviders(<NotificationsPage />);
    expect(await screen.findByText('2 hours ago')).toBeInTheDocument();
    expect(String(errors.mock.calls)).not.toContain('ENVIRONMENT_FALLBACK');
    errors.mockRestore();
  });

  it('says now for a row dated ahead of this device', async () => {
    const ahead = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 0 }),
      'GET /api/v1/notifications': () =>
        json({ items: [row(1, { createdAt: ahead })], nextCursor: null }),
    });
    renderWithProviders(<NotificationsPage />);
    expect(await screen.findByText('now')).toBeInTheDocument();
  });

  it('lists read and unread rows and marks the unread one', async () => {
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 1 }),
      'GET /api/v1/notifications': () =>
        json({ items: [row(1), row(2, { readAt: '2026-12-11T11:00:00.000Z' })], nextCursor: null }),
    });
    renderWithProviders(<NotificationsPage />);
    expect(await screen.findByText(label(t.sentence.newFollower, 'Reader 1'))).toBeInTheDocument();
    expect(screen.getByText(label(t.sentence.newFollower, 'Reader 2'))).toBeInTheDocument();
    expect(screen.getAllByText(t.unread)).toHaveLength(1);
  });

  it('shows a skeleton status while loading', () => {
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 0 }),
      'GET /api/v1/notifications': () => new Promise<Response>(() => {}),
    });
    renderWithProviders(<NotificationsPage />);
    expect(screen.getByText(t.loading)).toBeInTheDocument();
  });

  it('says when everything is read', async () => {
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 0 }),
      'GET /api/v1/notifications': () => json({ items: [], nextCursor: null }),
    });
    renderWithProviders(<NotificationsPage />);
    expect(await screen.findByText(t.emptyHeading)).toBeInTheDocument();
  });

  it('shows an error and loads again on Retry', async () => {
    let fail = true;
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 0 }),
      'GET /api/v1/notifications': () =>
        fail
          ? json({ title: 'x', status: 500, code: 'INTERNAL_ERROR', type: 'about:blank' }, 500)
          : json({ items: [row(1)], nextCursor: null }),
    });
    renderWithProviders(<NotificationsPage />);
    expect(await screen.findByText(t.errorHeading)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.retry }));
    expect(await screen.findByText(label(t.sentence.newFollower, 'Reader 1'))).toBeInTheDocument();
  });

  it('loads the next page with Load more', async () => {
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 2 }),
      'GET /api/v1/notifications': (_init, url) =>
        url.includes('cursor=c1')
          ? json({ items: [row(2)], nextCursor: null })
          : json({ items: [row(1)], nextCursor: 'c1' }),
    });
    renderWithProviders(<NotificationsPage />);
    await screen.findByText(label(t.sentence.newFollower, 'Reader 1'));
    await userEvent.click(screen.getByRole('button', { name: t.loadMore }));
    expect(await screen.findByText(label(t.sentence.newFollower, 'Reader 2'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.loadMore })).toBeNull();
  });

  it('Accept posts to the request route and the row goes after the refresh', async () => {
    let answered = false;
    const fetchMock = mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: answered ? 0 : 1 }),
      'GET /api/v1/notifications': () =>
        json({ items: answered ? [] : [request(1)], nextCursor: null }),
      'GET /api/v1/me/follow-requests': () => json({ items: [] }),
      'POST /api/v1/me/follow-requests/r1/accept': () => {
        answered = true;
        return new Response(null, { status: 204 });
      },
    });
    renderWithProviders(<NotificationsPage />);
    await userEvent.click(
      await screen.findByRole('button', { name: label(t.acceptLabel, 'Reader 1') }),
    );
    await waitFor(() =>
      expect(screen.queryByText(label(t.sentence.followRequest, 'Reader 1'))).toBeNull(),
    );
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith('/follow-requests/r1/accept')),
    ).toBe(true);
    expect(await screen.findByText(t.emptyHeading)).toBeInTheDocument();
  });

  it('a 404 on Decline toasts and refreshes the list', async () => {
    let gone = false;
    mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: 1 }),
      'GET /api/v1/notifications': () =>
        json({ items: gone ? [] : [request(1)], nextCursor: null }),
      'GET /api/v1/me/follow-requests': () => json({ items: [] }),
      'POST /api/v1/me/follow-requests/r1/decline': () => {
        gone = true;
        return json(
          { type: 'about:blank', title: 'Not found', status: 404, code: 'NOT_FOUND' },
          404,
        );
      },
    });
    renderWithProviders(<NotificationsPage />);
    await userEvent.click(
      await screen.findByRole('button', { name: label(t.declineLabel, 'Reader 1') }),
    );
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.actionError));
    expect(await screen.findByText(t.emptyHeading)).toBeInTheDocument();
  });

  it('Mark all as read posts and refreshes', async () => {
    let read = false;
    const fetchMock = mockApi({
      'GET /api/v1/notifications/unread-count': () => json({ count: read ? 0 : 1 }),
      'GET /api/v1/notifications': () =>
        json({
          items: [row(1, read ? { readAt: '2026-12-11T11:00:00.000Z' } : {})],
          nextCursor: null,
        }),
      'POST /api/v1/notifications/read-all': () => {
        read = true;
        return new Response(null, { status: 204 });
      },
    });
    renderWithProviders(<NotificationsPage />);
    await screen.findByText(t.unread);
    await userEvent.click(await screen.findByRole('button', { name: t.markAllRead }));
    await waitFor(() => expect(screen.queryByText(t.unread)).toBeNull());
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });
});
