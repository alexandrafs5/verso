'use client';

import type { BookStatus, LibraryItem, LibraryTag } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreIcon } from '@/components/ui/icons';
import { BOOK_STATUS_ORDER, TagDot } from '@/components/verso';
import { cn } from '@/lib/utils';
import { TAGS_HREF } from './LibraryFilters';
import { LogProgress } from '@/features/progress/LogProgress';
import { RemoveBookDialog } from './RemoveBookDialog';
import { useBookTags } from './use-book-tags';
import { useChangeStatus } from './use-change-status';

type CardMenuProps = {
  book: LibraryItem;
  /** Every tag of the user. */
  tags: LibraryTag[];
  /** Called before a request, so the page can keep the focus if the card leaves. */
  onChangeStart: (userBookId: string) => void;
  className?: string;
};

/** The quick menu of a grid card: status (SPEC 22), tags (SPEC 23) and removal (SPEC 24). */
export function CardMenu({ book, tags, onChangeStart, className }: CardMenuProps) {
  const t = useTranslations();
  const change = useChangeStatus();
  const trigger = useRef<HTMLButtonElement>(null);
  const [removing, setRemoving] = useState(false);
  const [logging, setLogging] = useState(false);
  const bookTags = useBookTags({ book, tags, onReloadStart: onChangeStart });

  // The trigger is disabled while pending, which drops the focus to the page. Bring it back,
  // unless the user has moved on.
  useEffect(() => {
    if (!change.isSuccess && !change.isError) return;
    if (document.activeElement === document.body) trigger.current?.focus({ preventScroll: true });
  }, [change.isSuccess, change.isError]);

  const onChange = (status: BookStatus) => {
    if (status === book.status) return;
    onChangeStart(book.userBookId);
    change.mutate({ userBookId: book.userBookId, status });
  };

  return (
    <>
      <DropdownMenu onOpenChange={bookTags.onMenuOpenChange}>
        <DropdownMenuTrigger asChild disabled={change.isPending}>
          <button
            ref={trigger}
            type="button"
            aria-label={t('libraryPage.more', { title: book.title })}
            aria-busy={change.isPending}
            className={cn(
              'inline-flex size-11 items-center justify-center rounded-(--radius-button) border border-border bg-raised text-foreground shadow-card disabled:opacity-50',
              focusRing,
              className,
            )}
          >
            <MoreIcon aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          // Scrolls when the tags do not fit on the screen.
          className="max-h-(--radix-dropdown-menu-content-available-height) max-w-64 overflow-y-auto"
        >
          {book.status === 'READING' && book.progress ? (
            <>
              {/* Aligned with the text of the items that have a check or a dot. */}
              <DropdownMenuItem className="pl-8" onSelect={() => setLogging(true)}>
                {t('logProgress.action')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuRadioGroup
            value={book.status}
            onValueChange={(next) => onChange(next as BookStatus)}
          >
            {BOOK_STATUS_ORDER.map((status) => (
              <DropdownMenuRadioItem key={status} value={status}>
                {t(`status.${status}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          {tags.length > 0 ? (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('libraryPage.bookTags.group')}</DropdownMenuLabel>
                {tags.map((tag) => (
                  <DropdownMenuCheckboxItem
                    key={tag.id}
                    checked={book.tags.some((own) => own.id === tag.id)}
                    onCheckedChange={(checked) => void bookTags.toggle(tag.id, checked === true)}
                    // Stays open, so several tags can change in one visit.
                    onSelect={(event) => event.preventDefault()}
                  >
                    <TagDot color={tag.color} />
                    <span className="truncate">{tag.name}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          ) : null}
          {/* Aligned with the text of the items that have a check or a dot. */}
          <DropdownMenuItem asChild className="pl-8">
            <Link href={TAGS_HREF}>{t('libraryPage.manageTags')}</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="pl-8" onSelect={() => setRemoving(true)}>
            {t('removeBook.title')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LogProgress open={logging} onOpenChange={setLogging} book={book} returnFocusRef={trigger} />
      <RemoveBookDialog
        open={removing}
        onOpenChange={setRemoving}
        book={book}
        returnFocusRef={trigger}
        onRemoveStart={() => onChangeStart(book.userBookId)}
      />
    </>
  );
}
