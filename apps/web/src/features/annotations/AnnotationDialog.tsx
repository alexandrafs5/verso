'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type Annotation, ANNOTATION_TEXT_MAX, type AnnotationType } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type RefObject, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { UnitToggle } from '@/features/progress/UnitToggle';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  type AnnotationErrorKey,
  annotationFormSchema,
  type StartPosition,
  toPosition,
} from './annotation-form';
import { FULL_SCREEN_ON_MOBILE, TEXT_AREA } from './dialog-layout';
import { useCreateAnnotation, useUpdateAnnotation } from './use-annotations';

export type AnnotationTarget =
  { mode: 'add'; type: AnnotationType } | { mode: 'edit'; annotation: Annotation };

type AnnotationDialogProps = {
  userBookId: string;
  /** Of the saved edition. */
  pageCount: number | null;
  target: AnnotationTarget;
  start: StartPosition;
  /** Where the focus goes on close. */
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

type FormValues = { text: string; value: string };

/** Add or edit a highlight or a bookmark (SPEC 32). Mounted only while open. */
export function AnnotationDialog({
  userBookId,
  pageCount,
  target,
  start,
  returnFocusRef,
  onClose,
}: AnnotationDialogProps) {
  const t = useTranslations('annotations.form');
  const tCommon = useTranslations('common');
  const type = target.mode === 'add' ? target.type : target.annotation.type;
  const highlight = type === 'HIGHLIGHT';
  const [unit, setUnit] = useState(start.unit);
  const create = useCreateAnnotation(userBookId);
  const update = useUpdateAnnotation(userBookId);
  const saving = target.mode === 'add' ? create : update;
  const initialText = target.mode === 'edit' ? (target.annotation.text ?? '') : '';

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(annotationFormSchema({ unit, pageCount }, highlight)),
    defaultValues: { text: initialText, value: start.value },
  });

  const pending = saving.isPending;
  const close = () => {
    if (!pending) onClose();
  };

  const switchUnit = (next: StartPosition['unit']) => {
    if (next === unit) return;
    setUnit(next);
    // A page and a percentage mean different things: do not carry the number over.
    setValue('value', next === start.unit ? start.value : '');
  };

  const onSubmit = handleSubmit((values) => {
    if (pending) return;
    const text = values.text.trim();
    if (target.mode === 'add') {
      create.mutate(
        {
          type: target.type,
          ...(highlight ? { text } : {}),
          ...toPosition(unit, values.value),
        },
        { onSuccess: onClose },
      );
      return;
    }
    const moved = unit !== start.unit || values.value.trim() !== start.value;
    const body = {
      ...(highlight && text !== initialText ? { text } : {}),
      ...(moved ? toPosition(unit, values.value) : {}),
    };
    if (Object.keys(body).length === 0) onClose();
    else update.mutate({ id: target.annotation.id, body }, { onSuccess: onClose });
  });

  const fieldError = (key: unknown) =>
    key ? t(key as AnnotationErrorKey, { max: ANNOTATION_TEXT_MAX }) : null;
  const textError = fieldError(errors.text?.message);
  const valueError = fieldError(errors.value?.message);
  const code = saving.error instanceof ApiError ? saving.error.code : null;
  const saveError = !saving.error
    ? null
    : code === 'NOT_FOUND'
      ? t('gone')
      : code === 'RATE_LIMITED'
        ? tCommon('rateLimited')
        : code === 'PROGRESS_OUT_OF_RANGE'
          ? t('valueTooHigh')
          : code === 'PAGE_COUNT_UNKNOWN'
            ? t('pageCountUnknown')
            : t('error');
  const title =
    target.mode === 'add'
      ? t(highlight ? 'addHighlightTitle' : 'addBookmarkTitle')
      : t(highlight ? 'editHighlightTitle' : 'editBookmarkTitle');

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
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          {highlight ? (
            <div className="grid gap-1.5">
              <label htmlFor="annotation-text" className="text-sm font-medium">
                {t('text')}
              </label>
              <textarea
                id="annotation-text"
                rows={7}
                aria-invalid={textError ? true : undefined}
                aria-describedby={textError ? 'annotation-text-error' : undefined}
                className={cn(TEXT_AREA, 'max-sm:min-h-[40dvh]')}
                {...register('text')}
              />
              {textError ? (
                <p id="annotation-text-error" className="text-sm text-danger">
                  {textError}
                </p>
              ) : null}
            </div>
          ) : null}
          {pageCount ? (
            <UnitToggle name="annotation-unit" value={unit} onChange={switchUnit} />
          ) : null}
          <div className="grid gap-1.5">
            <label htmlFor="annotation-position" className="text-sm font-medium">
              {unit === 'PAGES' ? t('page', { total: pageCount ?? 0 }) : t('percent')}
            </label>
            <Input
              id="annotation-position"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={valueError ? true : undefined}
              aria-describedby={valueError ? 'annotation-position-error' : undefined}
              className="max-w-32"
              {...register('value')}
            />
            {valueError ? (
              <p id="annotation-position-error" className="text-sm text-danger">
                {valueError}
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
