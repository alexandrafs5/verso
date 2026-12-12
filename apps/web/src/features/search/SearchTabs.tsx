'use client';

import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';

export type SearchTab = 'books' | 'users';

export const tabId = (tab: SearchTab): string => `search-tab-${tab}`;
export const panelId = (tab: SearchTab): string => `search-panel-${tab}`;

type Props = {
  active: SearchTab;
  onSelect: (tab: SearchTab) => void;
  /** False for a genre search: only the Books heading shows. */
  showUsers: boolean;
  /** Loaded books, e.g. "12+"; absent while loading. */
  booksCount?: string;
  /** Total users; absent while loading or on error. */
  usersCount?: number;
};

/** The S2 tabs (SPEC 44): ARIA tabs with arrow keys, Home and End. */
export function SearchTabs({ active, onSelect, showUsers, booksCount, usersCount }: Props) {
  const t = useTranslations('search.page');
  const refs = useRef<Record<SearchTab, HTMLButtonElement | null>>({ books: null, users: null });
  const order: SearchTab[] = ['books', 'users'];

  function onKeyDown(event: KeyboardEvent) {
    const at = order.indexOf(active);
    let next: SearchTab | null = null;
    if (event.key === 'ArrowRight') next = order[(at + 1) % order.length]!;
    else if (event.key === 'ArrowLeft') next = order[(at - 1 + order.length) % order.length]!;
    else if (event.key === 'Home') next = order[0]!;
    else if (event.key === 'End') next = order[order.length - 1]!;
    if (!next) return;
    event.preventDefault();
    onSelect(next);
    refs.current[next]?.focus();
  }

  const tab = (name: SearchTab, label: string, count?: string) => (
    <button
      key={name}
      ref={(node) => {
        refs.current[name] = node;
      }}
      type="button"
      role="tab"
      id={tabId(name)}
      aria-selected={active === name}
      aria-controls={panelId(name)}
      tabIndex={active === name ? 0 : -1}
      onClick={() => onSelect(name)}
      className={cn(
        '-mb-px flex min-h-11 items-center gap-1.5 border-b pb-0 text-sm font-medium',
        active === name ? 'border-brass text-foreground' : 'border-transparent text-muted',
        focusRing,
      )}
    >
      {label}
      {count === undefined ? null : <span className="font-normal text-muted">{count}</span>}
    </button>
  );

  if (!showUsers) {
    return (
      <div className="mb-1 flex gap-7 border-b border-border">
        <span className="-mb-px flex gap-1.5 border-b border-brass pb-3 text-sm font-medium">
          {t('heading')}
          {booksCount === undefined ? null : (
            <span className="font-normal text-muted">{booksCount}</span>
          )}
        </span>
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={t('tabsLabel')}
      onKeyDown={onKeyDown}
      className="mb-1 flex gap-7 border-b border-border"
    >
      {tab('books', t('heading'), booksCount)}
      {tab(
        'users',
        usersCount === undefined ? t('tabUsers') : t('tabUsersCount', { count: usersCount }),
      )}
    </div>
  );
}
