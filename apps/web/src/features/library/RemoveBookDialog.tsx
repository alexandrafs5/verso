'use client';

import { useTranslations } from 'next-intl';
import { type RefObject, useEffect, useRef, useState } from 'react';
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
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useArchiveBook, useDeleteBook } from './use-remove-book';

type RemoveBookDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book: { userBookId: string; title: string };
  /** The list of archived books only deletes, so its dialog starts on the confirmation. */
  deleteOnly?: boolean;
  /** Where the focus goes on close. The opener is often a menu item that is gone by then. */
  returnFocusRef: RefObject<HTMLElement | null>;
  /** Called before a request that takes the book away from the screen. */
  onRemoveStart?: () => void;
  onRemoved?: () => void;
};

/** "Remove from library" (SPEC 24): archive, or delete with a second confirmation. */
export function RemoveBookDialog(props: RemoveBookDialogProps) {
  // Mounted only while open, so every visit starts on the first step.
  return props.open ? <RemoveBookContent {...props} /> : null;
}

function RemoveBookContent({
  onOpenChange,
  book,
  deleteOnly = false,
  returnFocusRef,
  onRemoveStart,
  onRemoved,
}: RemoveBookDialogProps) {
  const t = useTranslations('removeBook');
  const tCommon = useTranslations('common');
  const archive = useArchiveBook();
  const remove = useDeleteBook();
  const [confirming, setConfirming] = useState(deleteOnly);
  const cancel = useRef<HTMLButtonElement>(null);
  const pending = archive.isPending || remove.isPending;

  // Both steps start on the way out, never on a button that removes.
  useEffect(() => {
    cancel.current?.focus();
  }, [confirming]);

  const run = (mutation: typeof archive | typeof remove) => {
    if (pending) return;
    onRemoveStart?.();
    mutation.mutate(book.userBookId, {
      onSuccess: () => {
        onOpenChange(false);
        onRemoved?.();
      },
      // The book is already gone: nothing left to decide.
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'NOT_FOUND') onOpenChange(false);
      },
    });
  };

  const close = () => {
    if (!pending) onOpenChange(false);
  };

  // `aria-disabled`, not `disabled`: the pressed button keeps the focus while the request runs.
  const busy = { 'aria-disabled': pending, className: cn(focusRing, pending && 'opacity-50') };

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancel.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{confirming ? t('confirmTitle') : t('title')}</DialogTitle>
          <DialogDescription className="flex flex-col gap-2 break-words">
            {confirming ? (
              t('confirmBody', { title: book.title })
            ) : (
              <>
                <span className="font-medium text-foreground">{book.title}</span>
                <span>{t('body')}</span>
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {/* Reversed on phones, so the main action is on top there and last on wider screens. */}
        <DialogFooter className="sm:flex-wrap">
          <Button
            ref={cancel}
            variant="ghost"
            {...busy}
            onClick={() => {
              if (pending) return;
              if (confirming && !deleteOnly) setConfirming(false);
              else close();
            }}
          >
            {confirming && !deleteOnly ? t('back') : t('cancel')}
          </Button>
          {confirming ? (
            // Its own key: a double click on step 1 must not land on the confirmation.
            <Button key="confirm" variant="destructive" {...busy} onClick={() => run(remove)}>
              {t('delete')}
            </Button>
          ) : (
            <>
              <Button
                key="delete"
                variant="destructive"
                {...busy}
                onClick={() => {
                  if (!pending) setConfirming(true);
                }}
              >
                {t('delete')}
              </Button>
              <Button key="archive" {...busy} onClick={() => run(archive)}>
                {t('archive')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
