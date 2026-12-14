'use client';

import { GENRE_MAX, SEARCH_QUERY_MAX } from '@verso/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { XIcon, SearchIcon } from '@/components/ui/icons';
import { EmptyState } from '@/components/verso';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';
import { searchHref } from './search-href';
import { ManualAddLink, SearchResultsList } from './SearchResultsList';
import { panelId, SearchTabs, type SearchTab, tabId } from './SearchTabs';
import { UsersResultsList } from './UsersResultsList';
import { flattenSearchPages, useSearchBooks } from './use-search-books';
import { useSearchUsers } from './use-search-users';
import { useRecentSearches } from './use-recent-searches';

/** Text from the URL that is usable as a query, or null. */
function validQuery(raw: string | null, max: number): string | null {
  const value = raw?.trim() ?? '';
  return value.length >= 1 && value.length <= max ? value : null;
}

export function SearchPage() {
  const t = useTranslations('search');
  const router = useRouter();
  const params = useSearchParams();
  const { add, items: recents } = useRecentSearches();
  const inputRef = useRef<HTMLInputElement>(null);

  const rawQ = params.get('q') ?? '';
  // A non-blank genre over the limit makes the whole input invalid: no request, prompt shown.
  const rawGenre = params.get('genre')?.trim() ?? '';
  const genreInvalid = rawGenre.length > GENRE_MAX;
  const genre = rawGenre !== '' && !genreInvalid ? rawGenre : undefined;
  const q = genreInvalid ? null : validQuery(rawQ, SEARCH_QUERY_MAX);
  // A genre alone is a valid search; the prompt shows only when neither is usable.
  const hasSearch = q !== null || genre !== undefined;

  // Tabs show for a text search only: a genre is books only (SPEC 44).
  const showTabs = q !== null && genre === undefined;
  const tab: SearchTab = showTabs && params.get('tab') === 'users' ? 'users' : 'books';
  const booksQuery = useSearchBooks({ q: q ?? '', genre, minLength: 1 });
  const usersQuery = useSearchUsers({ q: q ?? '' });
  const { items: bookItems } = flattenSearchPages(booksQuery.data?.pages);
  const booksCount = booksQuery.data
    ? `${bookItems.length}${booksQuery.hasNextPage ? '+' : ''}`
    : undefined;
  const usersCount = usersQuery.data?.pages[0]?.total;

  const [text, setText] = useState(rawQ);
  // Keep the field in step with the URL (back button, quick-results Enter).
  useEffect(() => {
    setText(rawQ);
  }, [rawQ]);
  useEffect(() => {
    if (!hasSearch) inputRef.current?.focus();
  }, [hasSearch]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = text.trim();
    if (!next) return;
    add(next);
    router.push(searchHref(next, genre));
  }

  return (
    <div className="mx-auto max-w-[880px]">
      <form role="search" aria-label={t('label')} onSubmit={onSubmit}>
        <div className="relative">
          <SearchIcon
            width={18}
            height={18}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
          />
          <input
            ref={inputRef}
            type="search"
            value={text}
            maxLength={SEARCH_QUERY_MAX}
            onChange={(event) => setText(event.target.value)}
            aria-label={t('label')}
            placeholder={t('page.inputPlaceholder')}
            className={cn(
              'h-12 w-full rounded-(--radius-input) border border-border bg-surface pr-4 pl-[42px] text-base text-foreground placeholder:text-muted',
              'outline-none focus-visible:border-brass focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
            )}
          />
        </div>
      </form>
      <h1 className="sr-only">{t('page.heading')}</h1>

      {genre ? (
        <div className="mt-3">
          <span className="inline-flex items-center gap-1 rounded-(--radius-chip) border border-border bg-surface py-0.5 pr-0.5 pl-3 text-sm">
            {t('page.genreChip', { genre })}
            <button
              type="button"
              aria-label={t('page.removeGenre', { genre })}
              onClick={() => router.push(q ? searchHref(q) : '/search')}
              className={cn(
                'inline-flex size-11 items-center justify-center md:pointer-fine:size-8 rounded-(--radius-chip) text-muted hover:text-foreground',
                focusRing,
              )}
            >
              <XIcon width={14} height={14} />
            </button>
          </span>
        </div>
      ) : null}

      <div className="mt-6">
        {hasSearch ? (
          <div>
            <SearchTabs
              active={tab}
              showUsers={showTabs}
              booksCount={booksCount}
              usersCount={usersCount}
              onSelect={(next) =>
                router.replace(
                  searchHref(q ?? '', undefined, next === 'users' ? 'users' : undefined),
                )
              }
            />
            <div
              role={showTabs ? 'tabpanel' : undefined}
              id={showTabs ? panelId(tab) : undefined}
              aria-labelledby={showTabs ? tabId(tab) : undefined}
            >
              {tab === 'users' && q !== null ? (
                <UsersResultsList q={q} />
              ) : (
                <SearchResultsList q={q ?? undefined} genre={genre} />
              )}
            </div>
          </div>
        ) : recents.length > 0 ? (
          <div className="mt-1">
            <p className="text-[13px] text-muted">{t('recent.heading')}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {recents.map((item) => (
                <li key={item}>
                  <button
                    type="button"
                    onClick={() => {
                      add(item);
                      router.push(searchHref(item));
                    }}
                    className={cn(
                      'h-11 min-w-11 pointer-fine:h-[34px] pointer-fine:min-w-0 rounded-(--radius-chip) border border-border bg-surface px-3 text-sm transition-colors hover:border-muted',
                      focusRing,
                    )}
                  >
                    {item}
                  </button>
                </li>
              ))}
            </ul>
            <ManualAddLink />
          </div>
        ) : (
          <>
            <EmptyState heading={t('page.promptHeading')} description={t('page.promptBody')} />
            <ManualAddLink />
          </>
        )}
      </div>
    </div>
  );
}
