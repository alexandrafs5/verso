'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type Note, NOTE_BODY_MAX } from '@verso/shared';
import { useTranslations } from 'next-intl';
import type { RefObject } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { type AnnotationErrorKey, noteFormSchema } from './annotation-form';
import { FULL_SCREEN_ON_MOBILE, TEXT_AREA } from './dialog-layout';
import { useCreateNote, useUpdateNote } from './use-annotations';

type NoteDialogProps = {
  userBookId: string;
  annotationId: string;
  /** Absent for a new note. */
  note?: Note | undefined;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

/** Add or edit one note (SPEC 32). Mounted only while open. */
export function NoteDialog({
  userBookId,
  annotationId,
  note,
  returnFocusRef,
  onClose,
}: NoteDialogProps) {
  const t = useTranslations('annotations.form');
  const tCommon = useTranslations('common');
  const create = useCreateNote(userBookId);
  const update = useUpdateNote(userBookId);
  const saving = note ? update : create;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ body: string }>({
    resolver: zodResolver(noteFormSchema),
    defaultValues: { body: note?.body ?? '' },
  });

  const pending = saving.isPending;
  const close = () => {
    if (!pending) onClose();
  };
  const onSubmit = handleSubmit((values) => {
    if (pending) return;
    const body = values.body.trim();
    if (!note) create.mutate({ annotationId, body }, { onSuccess: onClose });
    else if (body === note.body) onClose();
    else update.mutate({ id: note.id, body }, { onSuccess: onClose });
  });

  const bodyError = errors.body?.message
    ? t(errors.body.message as AnnotationErrorKey, { max: NOTE_BODY_MAX })
    : null;
  const code = saving.error instanceof ApiError ? saving.error.code : null;
  const saveError = !saving.error
    ? null
    : code === 'NOT_FOUND'
      ? t('gone')
      : code === 'RATE_LIMITED'
        ? tCommon('rateLimited')
        : t('error');

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        aria-describedby={undefined}
        className={FULL_SCREEN_ON_MOBILE}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t(note ? 'editNoteTitle' : 'addNoteTitle')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="note-body" className="text-sm font-medium">
              {t('note')}
            </label>
            <textarea
              id="note-body"
              rows={10}
              aria-invalid={bodyError ? true : undefined}
              aria-describedby={bodyError ? 'note-body-error' : undefined}
              className={cn(TEXT_AREA, 'max-sm:min-h-[55dvh]')}
              {...register('body')}
            />
            {bodyError ? (
              <p id="note-body-error" className="text-sm text-danger">
                {bodyError}
              </p>
            ) : null}
          </div>
          {saveError ? (
            <p role="alert" className="text-sm text-danger">
              {saveError}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              {t('cancel')}
            </Button>
            <Button type="submit" aria-disabled={pending}>
              {pending ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
