'use client';

import { useTranslations } from 'next-intl';
import { type RefObject, useRef } from 'react';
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
import { useRestoreBook } from './use-remove-book';

type RestoreBookDialogProps = {
  userBookId: string;
  title: string;
  onClose: () => void;
  /** Where the focus goes after a restore, and after a cancel. */
  restoredFocusRef: RefObject<HTMLElement | null>;
  cancelledFocus: () => HTMLElement | null;
};

/** Offers to restore a book the user tried to add while it is archived (SPEC 24). */
export function RestoreBookDialog({
  userBookId,
  title,
  onClose,
  restoredFocusRef,
  cancelledFocus,
}: RestoreBookDialogProps) {
  const t = useTranslations('removeBook');
  const tCommon = useTranslations('common');
  const restore = useRestoreBook();
  const confirm = useRef<HTMLButtonElement>(null);
  const restored = useRef(false);
  const pending = restore.isPending;

  const close = () => {
    if (!pending) onClose();
  };

  const onRestore = () => {
    if (pending) return;
    restore.mutate(userBookId, {
      onSuccess: () => {
        restored.current = true;
        onClose();
      },
      // Deleted somewhere else: the add button works again.
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'NOT_FOUND') onClose();
      },
    });
  };

  // `aria-disabled`, not `disabled`: the pressed button keeps the focus while the request runs.
  const busy = { 'aria-disabled': pending, className: cn(focusRing, pending && 'opacity-50') };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          confirm.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = restored.current ? restoredFocusRef.current : cancelledFocus();
          target?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('restoreTitle')}</DialogTitle>
          <DialogDescription className="break-words">
            {t('restoreBody', { title })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" {...busy} onClick={close}>
            {t('cancel')}
          </Button>
          <Button ref={confirm} {...busy} onClick={onRestore}>
            {t('restore')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
