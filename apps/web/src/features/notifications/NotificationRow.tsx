'use client';

import type { NotificationItem } from '@verso/shared';
import Link from 'next/link';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { BellIcon } from '@/components/ui/icons';
import { ProfileAvatar } from '@/features/profile/ProfileAvatar';
import { cn } from '@/lib/utils';
import { describeNotification } from './describe-notification';
import { useAnswerRequest, useMarkRead } from './use-notifications';

type NotificationRowProps = {
  item: NotificationItem;
  /** Called after a click on the row, so a dropdown can close. */
  onNavigate?: () => void;
};

/** One notification: avatar, sentence, time, a brass dot when unread, and Accept or Decline on a request. */
export function NotificationRow({ item, onNavigate }: NotificationRowProps) {
  const t = useTranslations('notifications');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const markRead = useMarkRead();
  const answer = useAnswerRequest();
  const described = describeNotification(item);
  const unread = item.readAt === null;
  const createdAt = new Date(item.createdAt);
  const name = item.actor?.name ?? t('someone');
  const title = described.values.title;
  const sentence = {
    followRequest: () => t('sentence.followRequest', { name }),
    newFollower: () => t('sentence.newFollower', { name }),
    followAccepted: () => t('sentence.followAccepted', { name }),
    importFinished: () => t('sentence.importFinished'),
    manualBookApproved: () => t('sentence.manualBookApproved', { title }),
  }[described.sentence]();
  const requestId =
    item.type === 'FOLLOW_REQUEST' && typeof item.data['requestId'] === 'string'
      ? item.data['requestId']
      : null;

  const open = () => {
    if (unread) {
      markRead.mutate(item.id, { onError: () => toast.error(t('markError')) });
    }
    onNavigate?.();
  };
  const respond = (kind: 'accept' | 'decline') => {
    if (answer.isPending || requestId === null) return;
    answer.mutate({ kind, requestId }, { onError: () => toast.error(t('actionError')) });
  };

  const content = (
    <>
      {item.actor ? (
        <ProfileAvatar
          name={item.actor.name}
          image={item.actor.image}
          className="size-11 text-xl md:size-11"
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-round) bg-surface text-muted"
        >
          <BellIcon width={20} height={20} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm wrap-anywhere">{sentence}</span>
        <span className="block text-xs text-muted">
          {/* Clock skew: a server ahead of this device never shows a time in the future. */}
          {format.relativeTime(createdAt, createdAt > now ? createdAt : now)}
        </span>
      </span>
      {unread ? (
        <>
          <span aria-hidden="true" className="size-2 shrink-0 rounded-(--radius-round) bg-brass" />
          <span className="sr-only">{t('unread')}</span>
        </>
      ) : null}
    </>
  );
  const rowClass = cn(
    'flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-(--radius-card) py-1 text-left',
    focusRing,
  );

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2 last:border-b-0">
      {described.href ? (
        <Link href={described.href} className={rowClass} onClick={open}>
          {content}
        </Link>
      ) : (
        <button type="button" className={rowClass} onClick={open}>
          {content}
        </button>
      )}
      {requestId ? (
        <div className="flex gap-2 pl-14">
          <Button
            size="sm"
            aria-disabled={answer.isPending}
            aria-label={t('acceptLabel', { name })}
            onClick={() => respond('accept')}
          >
            {t('accept')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-disabled={answer.isPending}
            aria-label={t('declineLabel', { name })}
            onClick={() => respond('decline')}
          >
            {t('decline')}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
