'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef } from 'react';
import { focusRing, isActive } from '@/components/shell/nav';
import { cn } from '@/lib/utils';

/** The S13 sections, in the order they are listed. */
const SECTIONS = [
  { href: '/settings/profile', label: 'profileSettings.title' },
  { href: '/settings/account', label: 'accountSettings.title' },
  { href: '/settings/preferences', label: 'preferences.title' },
  { href: '/settings/privacy', label: 'privacyPage.title' },
  { href: '/settings/tags', label: 'tagsPage.title' },
  { href: '/settings/goal', label: 'goalPage.title' },
  { href: '/settings/data', label: 'dataPage.title' },
  { href: '/settings/delete', label: 'deleteAccount.title' },
] as const;

/** S13: sub-navigation on the left, as top tabs on phones. */
export function SettingsShell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);

  // On a phone the tabs scroll sideways: bring the current one into view.
  useEffect(() => {
    const current = nav.current?.querySelector('[aria-current="page"]');
    current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    <div>
      <h1>{t('settings.title')}</h1>
      <div className="mt-7 flex flex-col gap-6 md:grid md:grid-cols-[200px_minmax(0,1fr)] md:items-start md:gap-14">
        <nav ref={nav} aria-label={t('settings.navLabel')} className="shrink-0 overflow-x-auto">
          <ul className="flex gap-5 border-b border-border md:flex-col md:gap-0.5 md:border-b-0">
            {SECTIONS.map((section) => {
              const active = isActive(pathname, section.href);
              return (
                <li key={section.href}>
                  <Link
                    href={section.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      '-mb-px flex min-h-11 min-w-11 items-center justify-center md:justify-start whitespace-nowrap border-b border-transparent text-sm font-medium md:mb-0 md:rounded-(--radius-button) md:border-b-0 md:px-3.5 md:py-2.5',
                      active
                        ? 'border-brass text-foreground md:bg-surface'
                        : 'text-muted hover:text-foreground',
                      focusRing,
                    )}
                  >
                    {t(section.label)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="max-w-[640px] min-w-0">{children}</div>
      </div>
    </div>
  );
}
