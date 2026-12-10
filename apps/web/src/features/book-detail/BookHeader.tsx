'use client';

import { type BookStatus, type LibraryDetail, pickCoverTone } from '@verso/shared';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { AddToLibraryButton, BookCover, ProgressBar, RatingInput } from '@/components/verso';
import { authorHref } from '@/features/catalog/hrefs';
import { useLibraryFormat } from '@/features/library/library-format';
import { useChangeEdition } from '@/features/library/use-change-edition';
import { useChangeStatus } from '@/features/library/use-change-status';
import { LogProgress } from '@/features/progress/LogProgress';
import { useMe } from '@/features/me/use-me';
import { languageName } from '@/features/works/edition-utils';
import { EditionSelectorDialog } from '@/features/works/EditionSelectorDialog';
import { useWorkEditions } from '@/features/works/use-work-editions';
import { cn } from '@/lib/utils';
import { BOOK_LAYOUT } from './book-detail-layout';
import { BookMenu } from './BookMenu';
import { BookTags } from './BookTags';
import { useSetRating } from './use-book-detail';

/** The header of S8: cover, title, status, progress, rating, tags and the menu. */
export function BookHeader({ book }: { book: LibraryDetail }) {
  const t = useTranslations();
  const td = useTranslations('bookDetail');
  const locale = useLocale();
  const format = useLibraryFormat();
  const ratingStyle = useMe().data?.settings.ratingStyle;
  const changeStatus = useChangeStatus();
  const changeEdition = useChangeEdition();
  const editions = useWorkEditions(book.workRef);
  const setRating = useSetRating(book.userBookId);
  const [logging, setLogging] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const logButton = useRef<HTMLButtonElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);

  const authors = book.authors.map((author) => author.name).join(', ');
  const options: Record<BookStatus, string> = {
    WANT_TO_READ: t('status.WANT_TO_READ'),
    READING: t('status.READING'),
    READ: t('status.READ'),
    ABANDONED: t('status.ABANDONED'),
  };
  const { edition } = book;
  const details = [
    edition.language ? languageName(edition.language, locale) : null,
    edition.publisher,
    edition.year === null ? null : String(edition.year),
    edition.pageCount === null ? null : t('work.pages', { count: edition.pageCount }),
  ].filter((part): part is string => part !== null && part !== '');
  const rating = setRating.isPending ? (setRating.variables ?? null) : book.rating;
  const progress = book.progress;

  return (
    <div className={BOOK_LAYOUT}>
      <BookCover
        size="lg"
        title={book.title}
        author={book.authors[0]?.name}
        coverUrl={edition.coverUrl}
        coverAlt={
          authors
            ? td('coverAltBy', { title: book.title, authors })
            : td('coverAlt', { title: book.title })
        }
        tone={pickCoverTone(book.title)}
        className="mx-auto w-48 md:mx-0 md:w-64 [&_img]:shadow-(--shadow-high)"
      />
      <div className="flex min-w-0 flex-col items-start gap-4">
        <div className="flex w-full items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words font-serif">{book.title}</h1>
            {book.authors.length > 0 ? (
              <p className="mt-1 text-muted">
                {book.authors.map((author, index) => (
                  <span key={author.ref}>
                    {index > 0 ? ', ' : null}
                    <Link
                      href={authorHref(author.ref)}
                      className={cn('rounded-sm underline-offset-2 hover:underline', focusRing)}
                    >
                      {author.name}
                    </Link>
                  </span>
                ))}
              </p>
            ) : null}
          </div>
          <BookMenu book={book} />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          {details.length > 0 ? <p>{td('edition', { details: details.join(' · ') })}</p> : null}
          <Button
            ref={changeButton}
            variant="secondary"
            size="sm"
            disabled={!editions.data || changeEdition.isPending}
            onClick={() => setSelecting(true)}
          >
            {td('change')}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <AddToLibraryButton
            status={book.status}
            labels={{
              add: options.WANT_TO_READ,
              menu: t('library.chooseStatusFor', { title: book.title }),
              options,
            }}
            onAdd={() => undefined}
            onChange={(status) => {
              if (status !== book.status) {
                changeStatus.mutate({ userBookId: book.userBookId, status });
              }
            }}
            pending={changeStatus.isPending}
          />
          {book.readCount >= 2 ? (
            <span className="text-sm text-muted">
              <span aria-hidden="true">{td('rereadLine', { count: book.readCount })}</span>
              <span className="sr-only">{td('readCount', { count: book.readCount })}</span>
            </span>
          ) : null}
        </div>

        {progress ? (
          <div className="w-full max-w-md space-y-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span>
                {progress.percentBp === 0 && progress.currentPage === null
                  ? td('notStarted')
                  : format.progress(progress)}
              </span>
              <Button ref={logButton} size="sm" onClick={() => setLogging(true)}>
                {td('logProgress')}
              </Button>
            </div>
            <ProgressBar valueBp={progress.percentBp} label={td('progressLabel')} />
          </div>
        ) : null}

        {ratingStyle && book.status === 'READ' ? (
          <div className="space-y-1">
            <p className="text-sm font-medium">{td('rating')}</p>
            <RatingInput
              value={rating}
              style={ratingStyle}
              onChange={(next) => setRating.mutate(next)}
              labels={{
                clear: t('rating.clear'),
                star: (count) => t('rating.star', { count }),
                slider: t('rating.slider'),
                field: t('rating.field'),
              }}
            />
          </div>
        ) : null}

        <BookTags book={book} />
      </div>

      <LogProgress
        open={logging}
        onOpenChange={setLogging}
        book={book}
        returnFocusRef={logButton}
      />
      {editions.data ? (
        <EditionSelectorDialog
          open={selecting}
          onOpenChange={setSelecting}
          editions={editions.data}
          selectedRef={edition.ref}
          onSelect={(ref) => {
            if (ref !== edition.ref) {
              changeEdition.mutate({ userBookId: book.userBookId, editionRef: ref });
            }
          }}
          saves
          returnFocusRef={changeButton}
        />
      ) : null}
    </div>
  );
}
