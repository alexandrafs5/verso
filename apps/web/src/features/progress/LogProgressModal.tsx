'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { AnnotationType, LibraryItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type RefObject, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { currentPosition, type StartPosition } from '@/features/annotations/annotation-form';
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
import { Input } from '@/components/ui/input';
import { useLibraryFormat } from '@/features/library/library-format';
import { ProgressBar } from '@/components/verso';
import { useMe } from '@/features/me/use-me';
import { ApiError } from '@/lib/api-client';
import { todayIn } from '@/lib/time-zone';
import { cn } from '@/lib/utils';
import {
  effectiveUnit,
  type FormErrorKey,
  logFormSchema,
  previewBp,
  type ProgressScale,
  sessionHelper,
  toLogBody,
} from './progress-form';
import { useLogSession } from './use-log-session';
import { UnitToggle } from './UnitToggle';
import { useSetProgressStyle } from './use-set-progress-style';

type LoggedBook = Pick<LibraryItem, 'userBookId' | 'title' | 'progress'>;

type LogProgressModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book: LoggedBook;
  /** Where the focus goes on close. The opener is often a menu item that is gone by then. */
  returnFocusRef: RefObject<HTMLElement | null>;
  /** The save reached the last page or 100%: the page asks "Did you finish it?". */
  onSuggestFinish: () => void;
  /** "Add highlight" or "Add bookmark", with the position to start the form on. */
  onAnnotate: (type: AnnotationType, start: StartPosition) => void;
};

/** S9 Log progress (SPEC 27). Mounted only while open, so every visit starts clean. */
export function LogProgressModal(props: LogProgressModalProps) {
  return props.open && props.book.progress ? <LogProgressContent {...props} /> : null;
}

type FormValues = { value: string; date: string };

const SAVE_ERRORS = {
  NO_OPEN_READING: 'noOpenReading',
  READING_DATE_IN_FUTURE: 'dateFuture',
  PROGRESS_OUT_OF_RANGE: 'valueTooHigh',
} as const;

function LogProgressContent({
  onOpenChange,
  book,
  returnFocusRef,
  onSuggestFinish,
  onAnnotate,
}: LogProgressModalProps) {
  const t = useTranslations('logProgress');
  const tAnnotations = useTranslations('annotations');
  const tCommon = useTranslations('common');
  const format = useLibraryFormat();
  const progress = book.progress as NonNullable<LoggedBook['progress']>;
  const timeZone = useMe().data?.settings.timeZone ?? 'UTC';
  const today = useMemo(() => todayIn(timeZone), [timeZone]);
  const { pageCount } = progress;
  const hasPages = pageCount !== null && pageCount > 0;

  // Starts on the book's saved choice, else the user's default (DESIGN S9).
  const [unit, setUnit] = useState(effectiveUnit(progress.style, pageCount));
  const scale: ProgressScale = { unit, pageCount };

  const log = useLogSession();
  const setStyle = useSetProgressStyle();
  const value = useRef<HTMLInputElement | null>(null);
  // The annotation form takes the focus: do not send it back to the opener.
  const leaving = useRef(false);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(logFormSchema(scale, today)),
    defaultValues: { value: '', date: today },
  });
  const typed = watch('value');
  const bp = previewBp(scale, typed) ?? progress.percentBp;
  const helper = sessionHelper(scale, typed, progress);

  const switchUnit = (next: ProgressScale['unit']) => {
    if (next === unit || setStyle.isPending) return;
    const previous = unit;
    setUnit(next);
    // A page and a percentage mean different things: do not carry the number over.
    reset({ value: '', date: getValues('date') });
    log.reset();
    setStyle.mutate(
      { userBookId: book.userBookId, progressStyle: next },
      { onError: () => setUnit(previous) },
    );
  };

  const pending = log.isPending;
  const close = () => {
    if (!pending) onOpenChange(false);
  };

  const annotate = (type: AnnotationType) => {
    if (pending) return;
    leaving.current = true;
    // The position typed here when it is a valid one, else where the reader is.
    const start =
      previewBp(scale, typed) === null
        ? currentPosition(pageCount, { ...progress, style: unit })
        : { unit, value: typed.trim() };
    onOpenChange(false);
    onAnnotate(type, start);
  };

  const onSubmit = handleSubmit((values) => {
    if (pending) return;
    log.mutate(
      { userBookId: book.userBookId, body: toLogBody(scale, values, today) },
      {
        onSuccess: (saved) => {
          onOpenChange(false);
          if (saved.suggestFinish) onSuggestFinish();
        },
      },
    );
  });

  const fieldError = (key: FormErrorKey | undefined) => (key ? t(`errors.${key}`) : null);
  const valueError = fieldError(errors.value?.message as FormErrorKey | undefined);
  const dateError = fieldError(errors.date?.message as FormErrorKey | undefined);
  const saveKey = log.error ? saveErrorKey(log.error) : null;
  const saveError =
    saveKey === 'rateLimited' ? tCommon('rateLimited') : saveKey ? t(`errors.${saveKey}`) : null;

  const valueId = 'log-progress-value';
  const dateId = 'log-progress-date';
  const { ref: valueRef, ...valueField } = register('value');

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent
        closeLabel={tCommon('close')}
        aria-busy={pending}
        className="max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[14px] max-sm:px-5 max-sm:pt-6 max-sm:pb-8"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          value.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!leaving.current) returnFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription className="mt-0 text-[13px] break-words text-muted">
            {book.title} · {t('lastAt', { position: format.progress(progress) })}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-5">
          {hasPages ? (
            <UnitToggle name="log-progress-unit" value={unit} onChange={switchUnit} />
          ) : null}
          <div className="flex flex-wrap items-end gap-4">
            <div className="grid min-w-[150px] flex-1 gap-1.5">
              <label htmlFor={valueId} className="text-[13px] text-muted">
                {unit === 'PAGES' ? t('pageLabel') : t('percentField')}
              </label>
              <div
                className={cn(
                  'flex items-baseline gap-2.5 border-b pb-1.5',
                  valueError ? 'border-danger' : 'border-brass',
                )}
              >
                <input
                  id={valueId}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={
                    unit === 'PAGES' ? t('pageField', { total: pageCount ?? 0 }) : t('percentField')
                  }
                  aria-invalid={valueError ? true : undefined}
                  aria-describedby={cn(valueError && `${valueId}-error`, `${valueId}-helper`)}
                  className="w-full min-w-0 bg-transparent text-[44px] leading-[1.1] font-medium text-foreground tabular-nums outline-none"
                  {...valueField}
                  ref={(node) => {
                    valueRef(node);
                    value.current = node;
                  }}
                />
                <span aria-hidden="true" className="text-[15px] whitespace-nowrap text-muted">
                  {unit === 'PERCENT' ? '%' : t('ofTotal', { total: pageCount ?? 0 })}
                </span>
              </div>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor={dateId} className="text-[13px] text-muted">
                {t('dateField')}
              </label>
              <Input
                id={dateId}
                type="date"
                max={today}
                aria-invalid={dateError ? true : undefined}
                aria-describedby={dateError ? `${dateId}-error` : undefined}
                className="w-auto md:pointer-fine:h-10"
                {...register('date')}
              />
            </div>
          </div>
          <div>
            <ProgressBar valueBp={bp} label={t('barLabel')} />
            {valueError ? (
              <p id={`${valueId}-error`} className="mt-2.5 text-[13px] text-danger">
                {valueError}
              </p>
            ) : null}
            <p
              id={`${valueId}-helper`}
              aria-live="polite"
              className="mt-2.5 min-h-5 text-[13px] text-muted"
            >
              {helper
                ? helper.kind === 'pages'
                  ? t('helperPages', { count: helper.amount })
                  : t('helperPercent', { count: helper.amount })
                : null}
            </p>
            {dateError ? (
              <p id={`${dateId}-error`} className="text-[13px] text-danger">
                {dateError}
              </p>
            ) : null}
          </div>
          {saveError ? (
            <p role="alert" className="text-sm text-danger">
              {saveError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" size="sm" onClick={() => annotate('HIGHLIGHT')}>
              {tAnnotations('addHighlight')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => annotate('BOOKMARK')}>
              {tAnnotations('addBookmark')}
            </Button>
          </div>
          <DialogFooter className="flex-row justify-end">
            <Button
              type="button"
              variant="secondary"
              aria-disabled={pending}
              className={cn(
                'h-11 bg-transparent px-[18px] max-sm:flex-1',
                focusRing,
                pending && 'opacity-50',
              )}
              onClick={close}
            >
              {t('cancel')}
            </Button>
            {/* `aria-disabled`, not `disabled`: the pressed button keeps the focus while saving. */}
            <Button
              type="submit"
              aria-disabled={pending}
              className={cn('h-11 px-[22px] max-sm:flex-1', focusRing, pending && 'opacity-50')}
            >
              {pending ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function saveErrorKey(
  error: unknown,
): 'rateLimited' | 'noOpenReading' | 'dateFuture' | 'valueTooHigh' | 'generic' {
  if (error instanceof ApiError) {
    if (error.code === 'RATE_LIMITED') return 'rateLimited';
    if (error.code && error.code in SAVE_ERRORS) {
      return SAVE_ERRORS[error.code as keyof typeof SAVE_ERRORS];
    }
  }
  return 'generic';
}
