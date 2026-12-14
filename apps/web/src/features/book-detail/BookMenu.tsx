'use client';

import type { InheritableVisibility, LibraryDetail } from '@verso/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreIcon } from '@/components/ui/icons';
import { RemoveBookDialog } from '@/features/library/RemoveBookDialog';
import { useBookPrivacy } from '@/features/library/use-book-privacy';
import { useMe } from '@/features/me/use-me';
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

/** The "more" menu of S8: the actions of the current status, privacy (SPEC 33), then removal. */
export function BookMenu({ book }: { book: LibraryDetail }) {
  const t = useTranslations('bookDetail');
  const tp = useTranslations('bookPrivacy');
  const router = useRouter();
  const run = useLifecycleAction(book.userBookId);
  const privacy = useBookPrivacy(book.userBookId);
  const accountDefault = useMe().data?.settings.defaultAnnotationVisibility;
  const [removing, setRemoving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const actions = ACTIONS.filter((item) => item.status === book.status);
  const pending = run.isPending || privacy.isPending;
  const inherit =
    accountDefault === 'PUBLIC'
      ? 'inheritPublic'
      : accountDefault === 'PRIVATE'
        ? 'inheritPrivate'
        : 'inherit';
  const visibilities = [
    { value: 'PUBLIC', label: 'public' },
    { value: 'PRIVATE', label: 'private' },
    { value: 'INHERIT', label: inherit },
  ] as const;

  // The trigger is disabled while pending, which drops the focus to the page. Bring it back,
  // unless the user has moved on.
  useEffect(() => {
    if (!privacy.isSuccess && !privacy.isError) return;
    if (document.activeElement === document.body) trigger.current?.focus({ preventScroll: true });
  }, [privacy.isSuccess, privacy.isError]);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={pending}>
          <button
            ref={trigger}
            type="button"
            aria-label={t('menu', { title: book.title })}
            aria-busy={pending}
            className={cn(
              'inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-button) border border-border bg-surface text-foreground transition-colors hover:border-muted disabled:opacity-50 md:pointer-fine:size-10',
              focusRing,
            )}
          >
            <MoreIcon aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          // Scrolls when the menu does not fit on the screen.
          className="max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto"
        >
          {actions.map((item) => (
            <DropdownMenuItem
              key={item.action}
              className="pl-8"
              onSelect={() => run.mutate(item.action)}
            >
              {t(item.label)}
            </DropdownMenuItem>
          ))}
          {actions.length > 0 ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem
            className="pl-8"
            onSelect={() => privacy.mutate({ hiddenFromProfile: !book.hiddenFromProfile })}
          >
            {tp(book.hiddenFromProfile ? 'show' : 'hide')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup
            aria-label={tp('visibility')}
            value={book.annotationVisibility}
            onValueChange={(next) => {
              if (next !== book.annotationVisibility) {
                privacy.mutate({ annotationVisibility: next as InheritableVisibility });
              }
            }}
          >
            <DropdownMenuLabel>{tp('visibility')}</DropdownMenuLabel>
            {visibilities.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {tp(option.label)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="pl-8" onSelect={() => setRemoving(true)}>
            {t('menuRemove')}
          </DropdownMenuItem>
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
