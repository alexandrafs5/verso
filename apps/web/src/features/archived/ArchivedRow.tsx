'use client';

import { type ArchivedItem, pickCoverTone } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { BookCover } from '@/components/verso';
import { useLibraryFormat } from '@/features/library/library-format';
import { useCoverAlt } from '@/features/library/LibraryCard';
import { RemoveBookDialog } from '@/features/library/RemoveBookDialog';
import { useRestoreBook } from '@/features/library/use-remove-book';
import { useAuthorLine } from '@/lib/use-author-line';
import { cn } from '@/lib/utils';

type ArchivedRowProps = {
  book: ArchivedItem;
  /** Called before a request that takes the row away. */
  onLeaveStart: (userBookId: string) => void;
};

/** One archived book, with restore and delete. It links nowhere (SPEC 24). */
export function ArchivedRow({ book, onLeaveStart }: ArchivedRowProps) {
  const authorLine = useAuthorLine();
  const t = useTranslations('dataPage');
  const tRemove = useTranslations('removeBook');
  const format = useLibraryFormat();
  const coverAlt = useCoverAlt();
  const restore = useRestoreBook();
  const [deleting, setDeleting] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const pending = restore.isPending;

  return (
    <div
      aria-busy={pending}
      className="flex flex-col gap-3 border-b border-border py-3.5 md:flex-row md:items-center md:gap-3.5"
    >
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <BookCover
          size="sm"
          title={book.title}
          coverUrl={book.coverUrl}
          coverAlt={coverAlt(book)}
          tone={pickCoverTone(book.title)}
          className="w-8"
        />
        <div className="min-w-0">
          <p className="font-serif text-xl leading-snug break-words">{book.title}</p>
          <p className="text-[13px] break-words text-muted">{authorLine(book.authors)}</p>
          <p className="text-[13px] text-muted">
            {t('archivedOn', { date: format.day(book.archivedAt) })}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {/* `aria-disabled` keeps the focus while the request runs. */}
        <Button
          variant="secondary"
          size="sm"
          aria-label={t('restoreNamed', { title: book.title })}
          aria-disabled={pending}
          className={cn(focusRing, pending && 'opacity-50')}
          onClick={() => {
            if (pending) return;
            onLeaveStart(book.userBookId);
            restore.mutate(book.userBookId);
          }}
        >
          {tRemove('restore')}
        </Button>
        <Button
          ref={deleteButton}
          variant="ghost"
          size="sm"
          aria-label={t('deleteNamed', { title: book.title })}
          aria-disabled={pending}
          className={cn('text-danger', focusRing, pending && 'opacity-50')}
          onClick={() => {
            if (!pending) setDeleting(true);
          }}
        >
          {tRemove('delete')}
        </Button>
      </div>
      <RemoveBookDialog
        deleteOnly
        open={deleting}
        onOpenChange={setDeleting}
        book={book}
        returnFocusRef={deleteButton}
        onRemoveStart={() => onLeaveStart(book.userBookId)}
      />
    </div>
  );
}
