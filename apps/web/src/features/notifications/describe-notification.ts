import type { NotificationItem } from '@verso/shared';

export type NotificationSentence =
  'followRequest' | 'newFollower' | 'followAccepted' | 'importFinished' | 'manualBookApproved';

export type DescribedNotification = {
  /** Key under `notifications.sentence` in the message catalogs. */
  sentence: NotificationSentence;
  /** Values of the sentence. `name` is empty when the actor is gone. */
  values: { name: string; title: string };
  /** Where a click goes. Null when the row has nothing to open. */
  href: string | null;
};

/** The sentence and the target of one notification (SPEC 48). Pure: the row translates it. */
export function describeNotification(item: NotificationItem): DescribedNotification {
  const name = item.actor?.name ?? '';
  const profile = item.actor ? `/u/${encodeURIComponent(item.actor.username)}` : null;
  const title = typeof item.data['title'] === 'string' ? item.data['title'] : '';
  const workId = typeof item.data['workId'] === 'string' ? item.data['workId'] : null;

  switch (item.type) {
    case 'FOLLOW_REQUEST':
      return { sentence: 'followRequest', values: { name, title }, href: profile };
    case 'NEW_FOLLOWER':
      return { sentence: 'newFollower', values: { name, title }, href: profile };
    case 'FOLLOW_ACCEPTED':
      return { sentence: 'followAccepted', values: { name, title }, href: profile };
    case 'IMPORT_FINISHED':
      return { sentence: 'importFinished', values: { name, title }, href: '/settings/data' };
    case 'MANUAL_BOOK_APPROVED':
      return {
        sentence: 'manualBookApproved',
        values: { name, title },
        href: workId ? `/works/${encodeURIComponent(workId)}` : null,
      };
  }
}
