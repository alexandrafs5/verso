'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { BackButton } from '@/components/shell/BackButton';
import { focusRing, isActive } from '@/components/shell/nav';
import { cn } from '@/lib/utils';

/** Only the sections that exist. Later tasks of S13 add theirs here. */
const SECTIONS = [
  { href: '/settings/tags', label: 'tagsPage.title' },
  { href: '/settings/data', label: 'dataPage.title' },
] as const;

/** S13: sub-navigation on the left, as top tabs on phones. */
export function SettingsShell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname();

  return (
    <div className="mx-auto max-w-(--content-max) px-4 py-8">
      <BackButton className="mb-4" />
      <h1>{t('settings.title')}</h1>
      <div className="mt-6 flex flex-col gap-6 md:flex-row md:gap-10">
        <nav aria-label={t('settings.navLabel')} className="shrink-0 md:w-48">
          <ul className="flex gap-1 border-b border-border md:flex-col md:border-b-0">
            {SECTIONS.map((section) => {
              const active = isActive(pathname, section.href);
              return (
                <li key={section.href}>
                  <Link
                    href={section.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-medium md:min-h-9 md:border-b-0 md:border-l-2',
                      active ? 'border-brass text-foreground' : 'text-muted hover:text-foreground',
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
        <div className="min-w-0 max-w-2xl flex-1">{children}</div>
      </div>
    </div>
  );
}
