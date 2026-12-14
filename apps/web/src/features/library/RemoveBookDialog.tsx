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

const OPTIONS = [
  { key: 'archive', danger: false },
  { key: 'delete', danger: true },
] as const;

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
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {confirming ? (
          <DialogFooter className="sm:flex-wrap">
            <Button
              ref={cancel}
              variant="ghost"
              {...busy}
              onClick={() => {
                if (pending) return;
                if (!deleteOnly) setConfirming(false);
                else close();
              }}
            >
              {deleteOnly ? t('cancel') : t('back')}
            </Button>
            {/* Its own key: a double click on step 1 must not land on the confirmation. */}
            <Button key="confirm" variant="destructive" {...busy} onClick={() => run(remove)}>
              {t('delete')}
            </Button>
          </DialogFooter>
        ) : (
          <div className="flex flex-col gap-4">
            {OPTIONS.map(({ key, danger }) => (
              <button
                key={key}
                type="button"
                aria-labelledby={`remove-${key}-label`}
                aria-describedby={`remove-${key}-hint`}
                aria-disabled={pending}
                onClick={() => {
                  if (pending) return;
                  if (key === 'archive') run(archive);
                  else setConfirming(true);
                }}
                className={cn(
                  'rounded-(--radius-button) border border-border bg-surface p-4 text-left transition-colors hover:border-muted',
                  focusRing,
                  pending && 'opacity-50',
                )}
              >
                <span
                  id={`remove-${key}-label`}
                  className={cn('block text-[15px] font-medium', danger && 'text-danger')}
                >
                  {t(key)}
                </span>
                <span id={`remove-${key}-hint`} className="mt-[3px] block text-[13px] text-muted">
                  {t(`${key}Hint`)}
                </span>
              </button>
            ))}
            <Button
              ref={cancel}
              variant="secondary"
              aria-disabled={pending}
              className={cn('self-end bg-transparent', focusRing, pending && 'opacity-50')}
              onClick={close}
            >
              {t('cancel')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
