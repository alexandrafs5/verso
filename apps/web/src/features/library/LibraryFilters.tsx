'use client';

import type { BookStatus, LibraryCounts } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';

/** Tab order of DESIGN S7. "ALL" stands for no status filter. */
export const LIBRARY_TABS = ['READING', 'READ', 'WANT_TO_READ', 'ABANDONED', 'ALL'] as const;

export type LibraryTab = BookStatus | 'ALL';

/** The status tabs with their counts. The `Tabs` root lives in the page, around the panel. */
export function StatusTabs({ counts }: { counts: LibraryCounts | undefined }) {
  const t = useTranslations();

  return (
    <TabsList aria-label={t('libraryPage.tabsLabel')}>
      {LIBRARY_TABS.map((tab) => (
        <TabsTrigger key={tab} value={tab}>
          {tab === 'ALL' ? t('libraryPage.all') : t(`status.${tab}`)}
          {counts ? (
            <span className="font-normal text-muted tabular-nums">{counts[tab]}</span>
          ) : null}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
