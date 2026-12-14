'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useMarkAllRead, useUnreadCount } from './use-notifications';

/** "Mark all as read". Stays focusable at 0 unread, but does nothing. */
export function MarkAllReadButton() {
  const t = useTranslations('notifications');
  const count = useUnreadCount();
  const markAll = useMarkAllRead();
  const none = (count.data?.count ?? 0) === 0;

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-disabled={none || markAll.isPending}
      className={none ? 'opacity-50' : undefined}
      onClick={() => {
        if (none || markAll.isPending) return;
        markAll.mutate(undefined, { onError: () => toast.error(t('markError')) });
      }}
    >
      {t('markAllRead')}
    </Button>
  );
}
