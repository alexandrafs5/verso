'use client';

import { pickCoverTone, type WorkSummary } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type RefObject, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover } from '@/components/verso';
import { flattenSearchPages, useSearchBooks } from '@/features/search/use-search-books';
import { useAuthorLine } from '@/lib/use-author-line';
import { useDebouncedValue } from '@/lib/use-debounced-value';

const MIN_QUERY = 3;
const SEARCH_DEBOUNCE_MS = 300;

/** Goodreads adds `(Series, #n)` to titles, which a catalog search does not know. */
export const searchTitle = (title: string): string =>
  title.replace(/\s*\([^()]*#[^()]*\)\s*$/, '').trim();

type FindBookDialogProps = {
  title: string;
  pending: boolean;
  onClose: () => void;
  onPick: (workRef: string) => void;
  /** Where the focus goes on close: there is no `DialogTrigger`. */
  returnFocusRef: RefObject<HTMLButtonElement | null>;
};

export function FindBookDialog({
  title,
  pending,
  onClose,
  onPick,
  returnFocusRef,
}: FindBookDialogProps) {
  const t = useTranslations('importPage.find');
  const tCommon = useTranslations('common');
  const tAdmin = useTranslations('admin');
  const authorLine = useAuthorLine();
  const groupName = useId();
  const [text, setText] = useState(() => searchTitle(title));
  const [selected, setSelected] = useState<WorkSummary | null>(null);
  const debounced = useDebouncedValue(text, SEARCH_DEBOUNCE_MS);
  const query = useSearchBooks({ q: debounced, minLength: MIN_QUERY, keepPrevious: true });
  // The folded matches too (SPEC 17): an unmatched book is often the obscure one.
  const found = flattenSearchPages(query.data?.pages);
  const works = [...found.items, ...found.moreMatches];
  // A choice that left the results cannot be sent.
  const picked = works.find((work) => work.ref === selected?.ref);
  const typed = text.trim().length >= MIN_QUERY;

  let status = '';
  if (query.isFetching && typed) status = t('searching');
  else if (query.isSuccess && typed) status = t('resultsCount', { count: works.length });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className="max-w-[560px]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('help')}</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t('searchLabel')}
          <Input
            type="search"
            value={text}
            autoComplete="off"
            onChange={(event) => {
              setText(event.target.value);
              setSelected(null);
            }}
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
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-danger">{t('searchError')}</p>
            <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
              {tCommon('retry')}
            </Button>
          </div>
        ) : null}
        {typed && query.isSuccess && works.length === 0 ? (
          <p className="text-sm text-muted">{t('noResults')}</p>
        ) : null}
        {typed && works.length > 0 ? (
          <fieldset className="flex max-h-72 flex-col overflow-y-auto">
            <legend className="sr-only">{t('resultsLabel')}</legend>
            {works.map((work) => {
              const authors = authorLine(work.authors.map((author) => author.name));
              return (
                <label
                  key={work.ref}
                  className="flex cursor-pointer items-center gap-3 rounded-(--radius-card) border border-transparent px-2 py-2 has-[:checked]:border-accent has-[:checked]:bg-surface has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
                >
                  <input
                    type="radio"
                    name={groupName}
                    className="size-4 shrink-0 accent-(--accent)"
                    checked={picked?.ref === work.ref}
                    onChange={() => setSelected(work)}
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
                      {[authors, work.firstPublishYear ?? ''].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        ) : null}
        <DialogFooter>
          <Button
            disabled={!picked}
            aria-disabled={pending}
            onClick={() => {
              if (picked && !pending) onPick(picked.ref);
            }}
          >
            {pending ? t('adding') : t('add')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
