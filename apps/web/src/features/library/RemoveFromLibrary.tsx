'use client';

import type { LibraryStatus } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { RemoveBookDialog } from './RemoveBookDialog';

type RemoveFromLibraryProps = {
  title: string;
  libraryStatus: LibraryStatus | null;
  onRemoveStart?: () => void;
  /** The add to library control, which takes the focus after a removal. */
  children: ReactNode;
};

/** The work page block of a book: its control, and "Remove from library" when saved (SPEC 24). */
export function RemoveFromLibrary({
  title,
  libraryStatus,
  onRemoveStart,
  children,
}: RemoveFromLibraryProps) {
  const t = useTranslations('removeBook');
  // Kept apart from `libraryStatus`: the dialog is still open when the book stops being saved.
  const [removing, setRemoving] = useState<string | null>(null);
  const control = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // The button after a cancel; the add button once the book is gone.
  const returnFocus = useMemo(
    () => ({
      get current(): HTMLElement | null {
        return button.current ?? control.current?.querySelector('button') ?? null;
      },
    }),
    [],
  );

  return (
    <div className="flex flex-col items-start gap-1">
      <div ref={control}>{children}</div>
      {libraryStatus ? (
        <Button
          ref={button}
          variant="link"
          size="sm"
          className={cn('px-0 text-muted underline', focusRing)}
          onClick={() => setRemoving(libraryStatus.userBookId)}
        >
          {t('title')}
        </Button>
      ) : null}
      <RemoveBookDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        book={{ userBookId: removing ?? '', title }}
        returnFocusRef={returnFocus}
        onRemoveStart={onRemoveStart}
      />
    </div>
  );
}
