import type { NotificationItem } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { describeNotification } from './describe-notification';

const actor = { id: 'u1', username: 'ana', name: 'Ana', image: null };
const item = (over: Partial<NotificationItem>): NotificationItem => ({
  id: 'n1',
  type: 'NEW_FOLLOWER',
  actor,
  data: {},
  readAt: null,
  createdAt: '2026-12-11T10:00:00.000Z',
  ...over,
});

describe('describeNotification', () => {
  it('links the three social types to the profile of the actor', () => {
    for (const [type, sentence] of [
      ['FOLLOW_REQUEST', 'followRequest'],
      ['NEW_FOLLOWER', 'newFollower'],
      ['FOLLOW_ACCEPTED', 'followAccepted'],
    ] as const) {
      expect(describeNotification(item({ type }))).toMatchObject({
        sentence,
        values: { name: 'Ana' },
        href: '/u/ana',
      });
    }
  });

  it('sends a finished import to Settings, Data', () => {
    expect(
      describeNotification(
        item({ type: 'IMPORT_FINISHED', actor: null, data: { importId: 'i1' } }),
      ),
    ).toMatchObject({ sentence: 'importFinished', href: '/settings/data' });
  });

  it('sends an approved manual book to its work page with the title', () => {
    expect(
      describeNotification(
        item({
          type: 'MANUAL_BOOK_APPROVED',
          actor: null,
          data: { workId: 'w 1', title: 'My Book' },
        }),
      ),
    ).toMatchObject({
      sentence: 'manualBookApproved',
      values: { title: 'My Book' },
      href: '/works/w%201',
    });
  });

  it('has no target when the data is missing', () => {
    expect(
      describeNotification(item({ type: 'MANUAL_BOOK_APPROVED', actor: null })).href,
    ).toBeNull();
    expect(describeNotification(item({ actor: null })).href).toBeNull();
  });
});
