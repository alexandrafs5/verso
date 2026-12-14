'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeftIcon, SearchIcon } from '@/components/ui/icons';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { TopBarSearch } from '@/features/search/TopBarSearch';
import { cn } from '@/lib/utils';
import { AvatarMenu } from './AvatarMenu';
import { focusRing, isActive, isTabRoot, topNavItems } from './nav';
import type { ShellUser } from './types';

type TopBarProps = {
  user: ShellUser;
  onSignOut(): void;
};

const iconButton = cn(
  'inline-flex size-11 items-center justify-center rounded-(--radius-button) text-foreground hover:bg-background md:pointer-fine:size-10',
  focusRing,
);

export function TopBar({ user, onSignOut }: TopBarProps) {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const router = useRouter();
  const showBack = !isTabRoot(pathname, user.username);
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background md:bg-surface">
      <div className="flex h-14 items-center gap-8 px-4 md:h-16 md:px-10">
        {showBack && (
          <button
            type="button"
            aria-label={t('back')}
            className={cn(iconButton, '-ml-2.5 md:hidden')}
            onClick={() => {
              if (window.history.length > 1) router.back();
              else router.push('/home');
            }}
          >
            <ArrowLeftIcon width={22} height={22} />
          </button>
        )}
        <Link
          href="/home"
          className={cn(
            'rounded-(--radius-chip) font-serif text-[28px] leading-none font-medium text-foreground italic pointer-coarse:py-2 md:w-[180px] md:text-[30px]',
            showBack && 'hidden md:block',
            focusRing,
          )}
        >
          {t('wordmark')}
        </Link>
        <nav aria-label={t('mainNav')} className="hidden h-full flex-1 justify-center md:flex">
          <ul className="flex h-full items-stretch gap-9">
            {topNavItems.map(({ key, href }) => {
              const active = isActive(pathname, href);
              return (
                <li key={key} className="flex">
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative inline-flex items-center justify-center px-0.5 text-sm pointer-coarse:min-w-11 font-medium transition-colors duration-150',
                      active ? 'text-foreground' : 'text-muted hover:text-foreground',
                      active &&
                        'after:absolute after:inset-x-0 after:bottom-[-1px] after:h-px after:bg-brass',
                      focusRing,
                    )}
                  >
                    {t(key)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1 md:ml-0 md:gap-2">
          {/* Below 768px the icon opens the search page; from 768px the field has a dropdown. */}
          <Link href="/search" aria-label={t('search')} className={cn(iconButton, 'md:hidden')}>
            <SearchIcon width={20} height={20} />
          </Link>
          <TopBarSearch className="hidden md:block" />
          <NotificationBell />
          <div className="hidden md:block">
            <AvatarMenu user={user} onSignOut={onSignOut} />
          </div>
        </div>
      </div>
    </header>
  );
}
