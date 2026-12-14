'use client';

import type { BookStatus, LibraryCounts, LibraryTag } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TagChip } from '@/components/verso';
import { linkClass } from '@/features/auth/AuthFormParts';
import { cn } from '@/lib/utils';

/** Tab order of DESIGN S7. "ALL" stands for no status filter. */
export const LIBRARY_TABS = ['READING', 'READ', 'WANT_TO_READ', 'ABANDONED', 'ALL'] as const;

export type LibraryTab = BookStatus | 'ALL';

/** The status tabs with their counts. The `Tabs` root lives in the page, around the panel. */
export function StatusTabs({
  counts,
  active,
}: {
  counts: LibraryCounts | undefined;
  active: LibraryTab;
}) {
  const t = useTranslations();
  const list = useRef<HTMLDivElement>(null);

  // On a phone the row scrolls, and "All", the default tab, is its last one.
  useEffect(() => {
    list.current
      ?.querySelector('[data-state="active"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  return (
    <TabsList ref={list} aria-label={t('libraryPage.tabsLabel')} className="gap-7">
      {LIBRARY_TABS.map((tab) => (
        // The row scrolls and would clip an outline drawn outside the tab.
        <TabsTrigger key={tab} value={tab} className="focus-visible:-outline-offset-2">
          {tab === 'ALL' ? t('libraryPage.all') : t(`status.${tab}`)}
          {counts ? (
            <span className="font-normal text-muted tabular-nums">{counts[tab]}</span>
          ) : null}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

type TagFilterProps = {
  /** Every tag of the user. */
  tags: LibraryTag[];
  selected: string[];
  onChange: (tagIds: string[]) => void;
};

export const TAGS_HREF = '/settings/tags';

/**
 * Multi-select tag chips and the way to manage them. The chips need a tag; the link is always
 * there, so a user without tags can create the first one (SPEC 23).
 */
export function TagFilter({ tags, selected, onChange }: TagFilterProps) {
  const t = useTranslations('libraryPage');

  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((tag) => tag !== id) : [...selected, id]);

  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      {tags.length > 0 ? (
        <div role="group" aria-label={t('tagsLabel')} className="flex min-w-0 flex-wrap gap-2">
          {tags.map((tag) => (
            <TagChip
              key={tag.id}
              name={tag.name}
              color={tag.color}
              selected={selected.includes(tag.id)}
              onToggle={() => toggle(tag.id)}
              className={focusRing}
            />
          ))}
        </div>
      ) : null}
      <Link
        href={TAGS_HREF}
        className={cn(
          linkClass,
          'ml-auto inline-flex min-h-11 items-center text-sm md:pointer-fine:min-h-8',
        )}
      >
        {t('manageTags')}
      </Link>
    </div>
  );
}
