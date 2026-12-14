'use client';

import { NOTIFICATIONS_DROPDOWN_SIZE } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { BellIcon } from '@/components/ui/icons';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { MarkAllReadButton } from './MarkAllReadButton';
import { NotificationList } from './NotificationList';
import { useNotifications, useUnreadCount } from './use-notifications';

const iconButton = cn(
  'relative inline-flex size-11 items-center justify-center rounded-(--radius-button) text-foreground hover:bg-background md:pointer-fine:size-10',
  focusRing,
);

/** The badge number: nothing at 0, "99+" above 99. */
function Badge({ count }: { count: number }) {
  const t = useTranslations('notifications');
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-1 right-0.5 inline-flex min-w-4 items-center justify-center rounded-(--radius-round) bg-accent px-1 text-[10px] leading-4 font-medium text-on-accent"
    >
      {count > 99 ? t('badgeOverflow') : count}
    </span>
  );
}

/**
 * The bell of the top bar (SPEC 48). From 768px it opens the latest 10; below it links to the page.
 * A failed count hides the badge and never blocks the bell.
 */
export function NotificationBell() {
  const t = useTranslations('notifications');
  const [open, setOpen] = useState(false);
  const count = useUnreadCount().data?.count ?? 0;
  const label = count > 0 ? t('bellUnread', { count }) : t('title');
  const latest = useNotifications(NOTIFICATIONS_DROPDOWN_SIZE, open);

  return (
    <>
      <Link href="/notifications" aria-label={label} className={cn(iconButton, 'md:hidden')}>
        <BellIcon width={20} height={20} />
        <Badge count={count} />
      </Link>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className={cn(iconButton, 'hidden md:inline-flex')}
          >
            <BellIcon width={20} height={20} />
            <Badge count={count} />
          </button>
        </PopoverTrigger>
        <PopoverContent aria-label={t('title')} className="hidden md:block">
          <div className="flex items-center justify-between border-b border-border py-1 pr-2 pl-4">
            <h2 className="text-sm font-medium">{t('title')}</h2>
            <MarkAllReadButton />
          </div>
          <div className="max-h-[28rem] overflow-y-auto">
            <NotificationList query={latest} compact onNavigate={() => setOpen(false)} />
          </div>
          <div className="border-t border-border">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className={cn(
                'flex min-h-11 items-center justify-center text-sm text-accent-text hover:underline',
                focusRing,
              )}
            >
              {t('seeAll')}
            </Link>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
