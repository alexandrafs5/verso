'use client';

import { type BookStatus, type LibraryDetail, pickCoverTone } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { LockIcon } from '@/components/ui/icons';
import { AddToLibraryButton, BookCover, ProgressBar, RatingInput } from '@/components/verso';
import { useLibraryFormat } from '@/features/library/library-format';
import { useChangeEdition } from '@/features/library/use-change-edition';
import { useChangeStatus } from '@/features/library/use-change-status';
import { LogProgress } from '@/features/progress/LogProgress';
import { useMe } from '@/features/me/use-me';
import { DescriptionSource } from '@/features/works/DescriptionSource';
import { languageName, workDescription } from '@/features/works/edition-utils';
import { BookTitleBlock } from '@/features/works/BookTitleBlock';
import { EditionSelectorDialog } from '@/features/works/EditionSelectorDialog';
import { Synopsis } from '@/features/works/Synopsis';
import { useWork } from '@/features/works/use-work';
import { useWorkEditions } from '@/features/works/use-work-editions';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import { BOOK_LAYOUT } from './book-detail-layout';
import { BookMenu } from './BookMenu';
import { BookTags } from './BookTags';
import { useSetRating } from './use-book-detail';

/** The header of S8: cover, title, status, progress, rating, tags and the menu. */
export function BookHeader({ book }: { book: LibraryDetail }) {
  const authorLine = useAuthorLine();
  const t = useTranslations();
  const td = useTranslations('bookDetail');
  const locale = useLocale();
  const format = useLibraryFormat();
  const ratingStyle = useMe().data?.settings.ratingStyle;
  const changeStatus = useChangeStatus();
  const changeEdition = useChangeEdition();
  const editions = useWorkEditions(book.workRef);
  const work = useWork(book.workRef).data ?? null;
  const setRating = useSetRating(book.userBookId);
  const [logging, setLogging] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const logButton = useRef<HTMLButtonElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);

  const authors = authorLine(book.authors.map((author) => author.name));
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
  const description = work ? workDescription(work, editions.data ?? [], locale) : null;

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
        hero
        className="mx-auto w-[168px] md:mx-0 md:w-[260px]"
      />
      <div className="flex min-w-0 flex-col gap-[22px]">
        <BookTitleBlock title={book.title} authors={book.authors} work={work} />

        {book.hiddenFromProfile ? (
          <p className="-mt-3 flex items-center justify-center gap-1.5 text-[13px] text-muted md:justify-start">
            <LockIcon aria-hidden="true" />
            {t('libraryPage.hidden')}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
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
          {progress ? (
            <Button ref={logButton} onClick={() => setLogging(true)}>
              {td('logProgress')}
            </Button>
          ) : null}
          <BookMenu book={book} />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-[13px] text-muted md:justify-start">
          {details.length > 0 ? <p>{td('edition', { details: details.join(' · ') })}</p> : null}
          {details.length > 0 ? <span aria-hidden="true">·</span> : null}
          <button
            ref={changeButton}
            type="button"
            disabled={!editions.data || changeEdition.isPending}
            onClick={() => setSelecting(true)}
            className={cn(
              'inline-flex min-h-11 items-center rounded-sm font-medium text-accent-text hover:underline disabled:opacity-50 md:pointer-fine:min-h-0',
              focusRing,
            )}
          >
            {td('change')}
          </button>
        </div>

        {book.readCount >= 2 ? (
          <p className="-mt-3 text-center text-[13px] text-muted md:text-left">
            <span aria-hidden="true">{td('rereadLine', { count: book.readCount })}</span>
            <span className="sr-only">{td('readCount', { count: book.readCount })}</span>
          </p>
        ) : null}

        {progress ? (
          <div className="w-full max-w-[520px]">
            <ProgressBar valueBp={progress.percentBp} label={td('progressLabel')} />
            <div className="mt-2 flex justify-between gap-3 text-[13px] text-muted tabular-nums">
              <span>
                {progress.percentBp === 0 && progress.currentPage === null
                  ? td('notStarted')
                  : format.progress(progress)}
              </span>
              <span>
                {progress.currentPage !== null && progress.pageCount !== null
                  ? t('home.reading.pagesLeft', {
                      count: Math.max(0, progress.pageCount - progress.currentPage),
                    })
                  : null}
              </span>
            </div>
          </div>
        ) : null}

        {ratingStyle && (book.canReview || book.rating !== null) ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="w-20 text-[13px] text-muted">{td('rating')}</p>
            <RatingInput
              value={rating}
              style={ratingStyle}
              onChange={(next) => setRating.mutate(next)}
              labels={{
                clear: t('rating.clear'),
                decrease: t('rating.decrease'),
                increase: t('rating.increase'),
                hint: t('rating.hint'),
                star: (count) => t('rating.star', { count }),
                slider: t('rating.slider'),
                field: t('rating.field'),
              }}
            />
          </div>
        ) : null}

        <BookTags book={book} />

        {description ? (
          <div>
            <Synopsis
              className="max-w-[620px]"
              text={description}
              readMoreLabel={t('work.readMore')}
              readLessLabel={t('work.readLess')}
            />
            <DescriptionSource source={work?.descriptionSource ?? null} />
          </div>
        ) : null}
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
          progress={book.progress}
          returnFocusRef={changeButton}
        />
      ) : null}
    </div>
  );
}
