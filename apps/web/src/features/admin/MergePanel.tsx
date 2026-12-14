'use client';

import type { WorkSummary } from '@verso/shared';
import { pickCoverTone } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover } from '@/components/verso';
import { flattenSearchPages, useSearchBooks } from '@/features/search/use-search-books';
import { useAuthorLine } from '@/lib/use-author-line';
import { useDebouncedValue } from '@/lib/use-debounced-value';

export const MERGE_MIN_QUERY = 3;
const SEARCH_DEBOUNCE_MS = 300;

type MergePanelProps = {
  /** The work being reviewed never shows as a target (it is private, so search hides it anyway). */
  selected: WorkSummary | null;
  onSelect: (work: WorkSummary) => void;
};

/** Finds the existing work a pending manual book duplicates (S16). */
export function MergePanel({ selected, onSelect }: MergePanelProps) {
  const t = useTranslations('admin.merge');
  const tAdmin = useTranslations('admin');
  const authorLine = useAuthorLine();
  const groupName = useId();
  const [text, setText] = useState('');
  const debounced = useDebouncedValue(text, SEARCH_DEBOUNCE_MS);
  const query = useSearchBooks({ q: debounced, minLength: MERGE_MIN_QUERY, keepPrevious: true });
  const works = flattenSearchPages(query.data?.pages).items;
  const typed = text.trim().length >= MERGE_MIN_QUERY;

  let status = '';
  if (query.isFetching && typed) status = t('searching');
  else if (query.isSuccess && typed) status = t('resultsCount', { count: works.length });

  return (
    <section aria-labelledby="merge-heading" className="flex flex-col gap-3">
      <h2 id="merge-heading" className="text-[20px] font-medium">
        {t('heading')}
      </h2>
      <p className="text-[14px] text-muted">{t('help')}</p>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t('searchLabel')}
        <Input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          autoComplete="off"
        />
      </label>
      <p role="status" className="sr-only">
        {status}
      </p>
      {!typed ? <p className="text-[13px] text-muted">{t('tooShort')}</p> : null}
      {typed && query.isPending ? (
        <div aria-hidden="true" className="flex flex-col gap-3">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : null}
      {typed && query.isError ? (
        <p role="alert" className="text-sm text-danger">
          {t('searchError')}
        </p>
      ) : null}
      {typed && query.isSuccess && works.length === 0 ? (
        <p className="text-sm text-muted">{t('noResults')}</p>
      ) : null}
      {works.length > 0 ? (
        <fieldset className="flex flex-col">
          <legend className="sr-only">{t('resultsLabel')}</legend>
          {works.map((work) => {
            const authors = authorLine(work.authors.map((a) => a.name));
            return (
              <label
                key={work.ref}
                className="flex cursor-pointer items-center gap-3 rounded-(--radius-card) border border-transparent px-2 py-2 has-[:checked]:border-accent has-[:checked]:bg-surface has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
              >
                <input
                  type="radio"
                  name={groupName}
                  className="size-4 shrink-0 accent-(--accent)"
                  checked={selected?.ref === work.ref}
                  onChange={() => onSelect(work)}
                />
                <BookCover
                  size="sm"
                  title={work.title}
                  author={authors || undefined}
                  coverUrl={work.coverUrl}
                  coverAlt={tAdmin('coverAlt', { title: work.title })}
                  tone={pickCoverTone(work.title)}
                  className="w-10 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-[17px] leading-tight break-words">
                    {work.title}
                  </span>
                  <span className="block text-[13px] break-words text-muted">
                    {[authors, work.firstPublishYear === null ? '' : String(work.firstPublishYear)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : null}
      <p className="text-[13px] text-muted" aria-live="polite">
        {selected ? t('selected', { title: selected.title }) : t('none')}
      </p>
    </section>
  );
}
