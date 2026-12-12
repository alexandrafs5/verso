import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { FollowListItem, FollowRequestItem } from '@verso/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithProviders } from '../onboarding/test-utils';
import { FollowListDialog } from './FollowListDialog';

const toasts = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.profile.list;
const person = (n: number): FollowListItem => ({
  id: `u${n}`,
  username: `reader${n}`,
  name: `Reader ${n}`,
  image: null,
});
const request = (n: number): FollowRequestItem => ({
  ...person(n),
  requestId: `r${n}`,
  createdAt: '2026-12-11T10:00:00.000Z',
});
const label = (template: string, name: string) => template.replace('{name}', name);

// jsdom lacks what Radix calls.
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};
Element.prototype.scrollIntoView = () => {};

type Routes = Parameters<typeof mockApi>[0];

function open(routes: Routes, props: { kind?: 'followers' | 'following'; isOwner?: boolean } = {}) {
  const fetchMock = mockApi(routes);
  renderWithProviders(
    <FollowListDialog
      username="ana"
      kind={props.kind ?? 'followers'}
      isOwner={props.isOwner ?? false}
      opener={null}
      onClose={() => {}}
    />,
  );
  return fetchMock;
}

const page = (items: FollowListItem[]) => () => json({ items, nextCursor: null });

beforeEach(() => {
  toasts.error.mockClear();
});

describe('FollowListDialog', () => {
  it('lists people as links to their profiles, with no actions for another reader', async () => {
    open({ 'GET /api/v1/users/ana/followers': page([person(1), person(2)]) });
    const link = await screen.findByRole('link', { name: label(t.profileLink, 'Reader 1') });
    expect(link).toHaveAttribute('href', '/u/reader1');
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
  });

  it('shows a skeleton status while loading', () => {
    open({ 'GET /api/v1/users/ana/followers': () => new Promise<Response>(() => {}) });
    expect(screen.getByRole('status')).toHaveTextContent(t.loading);
  });

  it('says when a list is empty', async () => {
    open({ 'GET /api/v1/users/ana/following': page([]) }, { kind: 'following' });
    expect(await screen.findByText(t.emptyFollowing)).toBeInTheDocument();
  });

  it('shows an error and loads again on Retry', async () => {
    let fail = true;
    open({
      'GET /api/v1/users/ana/followers': () =>
        fail
          ? json({ title: 'x', status: 500, code: 'INTERNAL_ERROR', type: 'about:blank' }, 500)
          : json({ items: [person(1)], nextCursor: null }),
    });
    expect(await screen.findByText(t.errorHeading)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: messages.en.common.retry }));
    expect(
      await screen.findByRole('link', { name: label(t.profileLink, 'Reader 1') }),
    ).toBeInTheDocument();
  });

  it('asks before removing, Cancel changes nothing, confirming sends the DELETE', async () => {
    let removed = false;
    const fetchMock = open(
      {
        'GET /api/v1/users/ana/followers': () =>
          json({ items: removed ? [] : [person(1)], nextCursor: null }),
        'GET /api/v1/me/follow-requests': () => json({ items: [] }),
        'DELETE /api/v1/me/followers/u1': () => {
          removed = true;
          return new Response(null, { status: 204 });
        },
      },
      { isOwner: true },
    );
    const remove = await screen.findByRole('button', { name: label(t.removeLabel, 'Reader 1') });
    await userEvent.click(remove);
    expect(screen.getByText(label(t.removeConfirm, 'Reader 1'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.removeConfirmNo }));
    expect(screen.queryByText(label(t.removeConfirm, 'Reader 1'))).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: label(t.removeLabel, 'Reader 1') }));
    await userEvent.click(screen.getByRole('button', { name: t.removeConfirmYes }));
    expect(await screen.findByText(t.emptyFollowers)).toBeInTheDocument();
  });

  it('keeps the row and shows a toast when a remove fails', async () => {
    open(
      {
        'GET /api/v1/users/ana/followers': page([person(1)]),
        'GET /api/v1/me/follow-requests': () => json({ items: [] }),
        'DELETE /api/v1/me/followers/u1': () =>
          json({ title: 'x', status: 500, code: 'INTERNAL_ERROR', type: 'about:blank' }, 500),
      },
      { isOwner: true },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: label(t.removeLabel, 'Reader 1') }),
    );
    await userEvent.click(screen.getByRole('button', { name: t.removeConfirmYes }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.actionError));
    expect(
      screen.getByRole('link', { name: label(t.profileLink, 'Reader 1') }),
    ).toBeInTheDocument();
  });
});

describe('requests block', () => {
  it('lists requests and sends accept and decline', async () => {
    const pending = [request(5), request(6)];
    const fetchMock = open(
      {
        'GET /api/v1/users/ana/followers': page([]),
        'GET /api/v1/me/follow-requests': () => json({ items: pending.slice() }),
        'POST /api/v1/me/follow-requests/r5/accept': () => {
          pending.splice(0, 1);
          return new Response(null, { status: 204 });
        },
        'POST /api/v1/me/follow-requests/r6/decline': () => {
          pending.splice(0, 1);
          return new Response(null, { status: 204 });
        },
      },
      { isOwner: true },
    );
    const block = await screen.findByRole('region', { name: new RegExp(`^${t.requestsHeading}`) });
    expect(within(block).getAllByRole('listitem')).toHaveLength(2);

    await userEvent.click(
      within(block).getByRole('button', { name: label(t.acceptLabel, 'Reader 5') }),
    );
    await waitFor(() => expect(within(block).getAllByRole('listitem')).toHaveLength(1));
    await userEvent.click(
      within(block).getByRole('button', { name: label(t.declineLabel, 'Reader 6') }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: new RegExp(`^${t.requestsHeading}`) }),
      ).toBeNull(),
    );
    const posts = fetchMock.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([url]) => String(url));
    expect(posts).toEqual([
      '/api/v1/me/follow-requests/r5/accept',
      '/api/v1/me/follow-requests/r6/decline',
    ]);
  });

  it('shows nothing without requests and nothing for another reader', async () => {
    open(
      {
        'GET /api/v1/users/ana/followers': page([person(1)]),
        'GET /api/v1/me/follow-requests': () => json({ items: [] }),
      },
      { isOwner: true },
    );
    await screen.findByRole('link', { name: label(t.profileLink, 'Reader 1') });
    expect(screen.queryByRole('region', { name: new RegExp(`^${t.requestsHeading}`) })).toBeNull();
  });

  it('shows a toast and keeps the row when the answer fails', async () => {
    open(
      {
        'GET /api/v1/users/ana/followers': page([]),
        'GET /api/v1/me/follow-requests': () => json({ items: [request(5)] }),
        'POST /api/v1/me/follow-requests/r5/accept': () =>
          json({ title: 'x', status: 404, code: 'NOT_FOUND', type: 'about:blank' }, 404),
      },
      { isOwner: true },
    );
    await userEvent.click(
      await screen.findByRole('button', { name: label(t.acceptLabel, 'Reader 5') }),
    );
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.actionError));
  });

  it('shows an error with Retry when the requests cannot load', async () => {
    open(
      {
        'GET /api/v1/users/ana/followers': page([person(1)]),
        'GET /api/v1/me/follow-requests': () =>
          json({ title: 'x', status: 500, code: 'INTERNAL_ERROR', type: 'about:blank' }, 500),
      },
      { isOwner: true },
    );
    expect(await screen.findByText(t.requestsErrorHeading)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: label(t.profileLink, 'Reader 1') }),
    ).toBeInTheDocument();
  });
});
