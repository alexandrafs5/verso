'use client';

import { type LibraryItem, type ProfileBook, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CheckIcon, XIcon } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { BookCover, ErrorState } from '@/components/verso';
import { FULL_SCREEN_ON_MOBILE } from '@/features/annotations/dialog-layout';
import type { LibraryParams } from '@/features/library/library-params';
import { uniqueBooks, useLibrary } from '@/features/library/use-library';
import { ApiError } from '@/lib/api-client';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { TagFill } from './TagFill';
import { useSaveFavorites } from './use-profile';

const MAX = 4;
const LIBRARY_PARAMS: LibraryParams = { status: null, tags: [], sort: 'title' };

const toBook = ({ workRef, title, authors, coverUrl }: LibraryItem): ProfileBook => ({
  workRef,
  title,
  authors,
  coverUrl,
});

type FavoritesDialogProps = {
  username: string;
  /** The favorites on the profile now. */
  current: ProfileBook[];
  onClose: () => void;
  /** Where the focus goes back to. */
  opener: HTMLElement | null;
};

/** Pick up to four books of the library; the order of the picks is the order on the profile. */
export function FavoritesDialog({ username, current, onClose, opener }: FavoritesDialogProps) {
  const t = useTranslations('profile.favoritesDialog');
  const tCommon = useTranslations('common');
  const authorLine = useAuthorLine();
  const [tagFilter, setTagFilter] = useState<{ id: string; name: string } | null>(null);
  const library = useLibrary(
    tagFilter ? { ...LIBRARY_PARAMS, tags: [tagFilter.id] } : LIBRARY_PARAMS,
  );
  const save = useSaveFavorites(username);
  const [selected, setSelected] = useState<ProfileBook[]>(current);
  const [error, setError] = useState<string | null>(null);

  // A book hidden from the profile cannot be pinned.
  const books = uniqueBooks(library.data?.pages ?? []).filter((book) => !book.hiddenFromProfile);
  const full = selected.length >= MAX;
  const isSelected = (workRef: string) => selected.some((book) => book.workRef === workRef);

  const toggle = (book: LibraryItem) => {
    setError(null);
    setSelected((list) =>
      list.some((item) => item.workRef === book.workRef)
        ? list.filter((item) => item.workRef !== book.workRef)
        : list.length < MAX
          ? [...list, toBook(book)]
          : list,
    );
  };

  const submit = () => {
    if (save.isPending) return;
    setError(null);
    save.mutate(
      selected.map((book) => book.workRef),
      {
        onSuccess: () => {
          toast.success(t('saved'));
          onClose();
        },
        onError: (failure) =>
          setError(
            failure instanceof ApiError && failure.code === 'FAVORITE_NOT_IN_LIBRARY'
              ? t('notInLibrary')
              : t('saveError'),
          ),
      },
    );
  };

  function list() {
    if (library.isPending) {
      return (
        <div aria-busy="true" className="grid gap-3">
          <p role="status" className="sr-only">
            {t('loading')}
          </p>
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-16 w-full" />
          ))}
        </div>
      );
    }
    if (library.isError && books.length === 0) {
      return (
        <ErrorState
          heading={t('errorHeading')}
          description={t('errorBody')}
          retryLabel={tCommon('retry')}
          onRetry={() => void library.refetch()}
        />
      );
    }
    if (books.length === 0 && !library.hasNextPage) {
      return (
        <div className="py-6 text-center">
          <p className="font-serif text-xl">{t('emptyHeading')}</p>
          <p className="mt-1 text-muted">{t('emptyBody')}</p>
          <Button asChild className="mt-4">
            <Link href="/search">{t('searchBooks')}</Link>
          </Button>
        </div>
      );
    }
    return (
      <>
        <ul aria-label={t('listLabel')} className="divide-y divide-border">
          {books.map((book) => {
            const picked = isSelected(book.workRef);
            return (
              <li key={book.userBookId}>
                <button
                  type="button"
                  aria-pressed={picked}
                  aria-disabled={full && !picked}
                  onClick={() => {
                    if (full && !picked) return;
                    toggle(book);
                  }}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-(--radius-card) px-2 py-2 text-left',
                    'transition-colors duration-(--duration-fast) hover:bg-surface',
                    full && !picked && 'opacity-50',
                    focusRing,
                  )}
                >
                  {/* The title beside it names the book. */}
                  <span aria-hidden="true" className="shrink-0">
                    <BookCover
                      size="sm"
                      title={book.title}
                      author={book.authors[0]}
                      coverUrl={book.coverUrl}
                      coverAlt=""
                      tone={pickCoverTone(book.title)}
                      className="w-10"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-serif text-[17px] leading-snug wrap-anywhere">
                      {book.title}
                    </span>
                    <span className="block text-[13px] wrap-anywhere text-muted">
                      {authorLine(book.authors)}
                    </span>
                  </span>
                  {picked ? <CheckIcon aria-hidden="true" className="text-accent" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
        {library.hasNextPage ? (
          <div className="mt-3 flex justify-center">
            <Button
              variant="secondary"
              aria-disabled={library.isFetchingNextPage}
              onClick={() => {
                if (!library.isFetchingNextPage) void library.fetchNextPage();
              }}
            >
              {library.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={tCommon('close')}
        className={cn('max-w-[560px] content-start', FULL_SCREEN_ON_MOBILE)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description', { max: MAX })}</DialogDescription>
        </DialogHeader>

        <TagFill
          max={MAX}
          value={tagFilter?.id ?? null}
          onResult={(result) => {
            setError(null);
            if (result.kind === 'fill') {
              setTagFilter(null);
              setSelected(result.books);
            } else {
              setTagFilter(result.tag);
            }
          }}
        />
        {tagFilter ? (
          <p role="status" className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
            {t('tagMany', { name: tagFilter.name, max: MAX })}
            <Button variant="link" size="sm" onClick={() => setTagFilter(null)}>
              {t('showAll')}
            </Button>
          </p>
        ) : null}

        <section aria-labelledby="favorites-selected">
          <h3
            id="favorites-selected"
            className="font-sans text-[13px] font-semibold tracking-[0.08em] text-muted uppercase"
          >
            {t('selected', { count: selected.length, max: MAX })}
          </h3>
          {selected.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('selectedEmpty')}</p>
          ) : (
            <ol className="mt-2 flex flex-wrap gap-2">
              {selected.map((book, index) => (
                <li
                  key={book.workRef}
                  className="flex min-h-11 max-w-full items-center gap-2 rounded-(--radius-chip) border border-border bg-surface py-1 pr-1 pl-3 text-sm"
                >
                  <span className="text-muted tabular-nums">{index + 1}</span>
                  <span className="min-w-0 truncate">{book.title}</span>
                  <button
                    type="button"
                    aria-label={t('remove', { title: book.title })}
                    onClick={() => {
                      setError(null);
                      setSelected((list) => list.filter((item) => item.workRef !== book.workRef));
                    }}
                    className={cn(
                      'inline-flex size-11 pointer-fine:size-9 shrink-0 items-center justify-center rounded-(--radius-chip) text-muted hover:text-foreground',
                      focusRing,
                    )}
                  >
                    <XIcon aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {full ? <p className="mt-2 text-sm text-muted">{t('full', { max: MAX })}</p> : null}
        </section>

        <div>{list()}</div>

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button aria-disabled={save.isPending} onClick={submit}>
            {save.isPending ? t('saving') : t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
