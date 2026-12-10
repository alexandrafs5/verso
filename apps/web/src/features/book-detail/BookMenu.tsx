'use client';

import type { LibraryDetail } from '@verso/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreIcon } from '@/components/ui/icons';
import { RemoveBookDialog } from '@/features/library/RemoveBookDialog';
import { cn } from '@/lib/utils';
import { type LifecycleAction, useLifecycleAction } from './use-book-detail';

const ACTIONS = [
  { status: 'READ', action: 'reread', label: 'menuReread' as const },
  { status: 'READING', action: 'abandon', label: 'menuAbandon' as const },
  { status: 'ABANDONED', action: 'resume', label: 'menuResume' as const },
  { status: 'ABANDONED', action: 'start-over', label: 'menuStartOver' as const },
] satisfies {
  status: LibraryDetail['status'];
  action: LifecycleAction;
  label: 'menuReread' | 'menuAbandon' | 'menuResume' | 'menuStartOver';
}[];

/** The "more" menu of S8: the actions of the current status, then removal (SPEC 28). */
export function BookMenu({ book }: { book: LibraryDetail }) {
  const t = useTranslations('bookDetail');
  const router = useRouter();
  const run = useLifecycleAction(book.userBookId);
  const [removing, setRemoving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const actions = ACTIONS.filter((item) => item.status === book.status);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={run.isPending}>
          <button
            ref={trigger}
            type="button"
            aria-label={t('menu', { title: book.title })}
            aria-busy={run.isPending}
            className={cn(
              'inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-button) border border-border bg-surface text-foreground transition-colors hover:border-muted disabled:opacity-50 md:size-10',
              focusRing,
            )}
          >
            <MoreIcon aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {actions.map((item) => (
            <DropdownMenuItem key={item.action} onSelect={() => run.mutate(item.action)}>
              {t(item.label)}
            </DropdownMenuItem>
          ))}
          {actions.length > 0 ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem onSelect={() => setRemoving(true)}>{t('menuRemove')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RemoveBookDialog
        open={removing}
        onOpenChange={setRemoving}
        book={book}
        returnFocusRef={trigger}
        onRemoved={() => router.replace('/library')}
      />
    </>
  );
}
