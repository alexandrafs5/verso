'use client';

import { useQuery } from '@tanstack/react-query';
import { pickCoverTone, type StatsBook, statsBooksResponseSchema } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { focusRing } from '@/components/shell/nav';
import { BookCover, ErrorState } from '@/components/verso';
import { FULL_SCREEN_ON_MOBILE } from '@/features/annotations/dialog-layout';
import { authorHref } from '@/features/catalog/hrefs';
import { useLibraryFormat } from '@/features/library/library-format';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';
import type { DateRange } from './stats-period';

/** What the list is about: a genre of the stats, or one of its authors. */
export type BooksSubject = { kind: 'genre' | 'author'; id: string; name: string };

type BooksDialogProps = {
  subject: BooksSubject;
  range: DateRange;
  onClose: () => void;
  /** Where the focus goes back to. */
  opener: HTMLElement | null;
};

/** The finished books behind the number of a genre or an author (SPEC 38). */
export function BooksDialog({ subject, range, onClose, opener }: BooksDialogProps) {
  const t = useTranslations('stats');
  const tCommon = useTranslations('common');
  const { from, to } = range;
  const books = useQuery({
    queryKey: queryKeys.statsBooks(subject.kind, subject.id, from, to),
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ [subject.kind]: subject.id });
      if (from && to) {
        query.set('from', from);
        query.set('to', to);
      }
      return api.get(`/api/v1/me/stats/books?${query.toString()}`, statsBooksResponseSchema, {
        signal,
      });
    },
  });

  function body() {
    if (books.data) {
      if (books.data.items.length === 0) return <p className="text-muted">{t('emptyPeriod')}</p>;
      return (
        <ul>
          {books.data.items.map((book, index) => (
            <BookRow key={book.userBookId ?? index} book={book} />
          ))}
        </ul>
      );
    }
    if (books.isError) {
      return (
        <ErrorState
          heading={t('errorTitle')}
          description={t('errorBody')}
          retryLabel={tCommon('retry')}
          onRetry={() => void books.refetch()}
        />
      );
    }
    return (
      <div aria-busy="true" className="grid gap-3">
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-16 w-full" />
        ))}
      </div>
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
          <DialogTitle className="wrap-anywhere">{subject.name}</DialogTitle>
          <DialogDescription>{t('books.description')}</DialogDescription>
          {subject.kind === 'author' ? (
            <Link
              href={authorHref(subject.id)}
              className={cn(
                'inline-flex min-h-11 w-fit items-center text-sm text-accent-text underline-offset-4 hover:underline',
                focusRing,
              )}
            >
              {t('books.authorPage')}
            </Link>
          ) : null}
        </DialogHeader>
        {body()}
      </DialogContent>
    </Dialog>
  );
}

function BookRow({ book }: { book: StatsBook }) {
  const t = useTranslations('stats.books');
  const authorLine = useAuthorLine();
  const format = useLibraryFormat();
  const authors = authorLine(book.authors);
  const content = (
    <>
      <BookCover
        size="sm"
        title={book.title}
        author={book.authors[0]}
        coverUrl={book.coverUrl}
        coverAlt={t('coverAlt', { title: book.title })}
        tone={pickCoverTone(book.title)}
        className="w-10"
      />
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-[19px] leading-snug wrap-anywhere">
          {book.title}
        </span>
        <span className="block text-[13px] wrap-anywhere text-muted">{authors}</span>
        <span className="block text-[13px] text-muted">
          {book.finishedOn
            ? t('finished', { date: format.calendarDay(book.finishedOn) })
            : t('unknownDate')}
          {book.reads > 1 ? ` · ×${book.reads}` : null}
        </span>
      </span>
    </>
  );
  const row = 'flex items-center gap-3 py-3';

  return (
    <li className="border-b border-border last:border-b-0">
      {book.userBookId ? (
        <Link href={`/library/${book.userBookId}`} className={cn(row, focusRing)}>
          {content}
        </Link>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}
