'use client';

import type { BookStatus, LibraryItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { focusRing } from '@/components/shell/nav';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreIcon } from '@/components/ui/icons';
import { BOOK_STATUS_ORDER } from '@/components/verso';
import { cn } from '@/lib/utils';
import { useChangeStatus } from './use-change-status';

type CardMenuProps = {
  book: LibraryItem;
  /** Called before the request, so the page can keep the focus if the card leaves. */
  onChangeStart: (userBookId: string) => void;
  className?: string;
};

/** The quick menu of a grid card: the status only (SPEC 22). */
export function CardMenu({ book, onChangeStart, className }: CardMenuProps) {
  const t = useTranslations();
  const change = useChangeStatus();
  const trigger = useRef<HTMLButtonElement>(null);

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
    <DropdownMenu>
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
      <DropdownMenuContent align="end">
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
