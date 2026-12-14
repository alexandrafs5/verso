'use client';

import type { SessionItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useDeleteSession } from './use-book-detail';

type DeleteSessionDialogProps = {
  session: SessionItem;
  /** The date as the row shows it. */
  day: string;
  returnFocus: HTMLElement | null;
  onClose: () => void;
};

/** Asks before a session is deleted (SPEC 28). Mounted only while open. */
export function DeleteSessionDialog({
  session,
  day,
  returnFocus,
  onClose,
}: DeleteSessionDialogProps) {
  const t = useTranslations('bookDetail.sessions');
  const tCommon = useTranslations('common');
  const remove = useDeleteSession();
  const pending = remove.isPending;

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // The row is gone after a delete: the focus then stays where the page puts it.
          returnFocus?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('deleteTitle')}</DialogTitle>
          <DialogDescription>{t('deleteBody', { date: day })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => !pending && onClose()}>
            {t('cancel')}
          </Button>
          <Button
            variant="destructive"
            aria-disabled={pending}
            onClick={() => {
              if (pending) return;
              remove.mutate(session.id, { onSuccess: onClose, onError: onClose });
            }}
          >
            {t('deleteConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
