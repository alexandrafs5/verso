'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { LibraryItem } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type RefObject, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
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
}: LogProgressModalProps) {
  const t = useTranslations('logProgress');
  const tCommon = useTranslations('common');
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
        className="max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          value.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription className="break-words">{book.title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          {hasPages ? (
            <div
              role="radiogroup"
              aria-label={t('unitLabel')}
              className="inline-flex w-fit rounded-(--radius-button) border border-border bg-surface p-0.5"
            >
              {(['PAGES', 'PERCENT'] as const).map((option) => (
                <label
                  key={option}
                  className={cn(
                    'inline-flex h-10 cursor-pointer items-center rounded-(--radius-button) px-4 text-sm font-medium text-muted md:h-8',
                    'has-checked:bg-raised has-checked:text-foreground has-checked:shadow-card',
                    'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
                  )}
                >
                  <input
                    type="radio"
                    name="log-progress-unit"
                    value={option}
                    checked={unit === option}
                    onChange={() => switchUnit(option)}
                    className="sr-only"
                  />
                  {option === 'PAGES' ? t('pages') : t('percent')}
                </label>
              ))}
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <label htmlFor={valueId} className="text-sm font-medium">
              {unit === 'PAGES' ? t('pageField', { total: pageCount ?? 0 }) : t('percentField')}
            </label>
            <div className="flex items-center gap-2">
              <Input
                id={valueId}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={valueError ? true : undefined}
                aria-describedby={cn(valueError && `${valueId}-error`, `${valueId}-helper`)}
                className="max-w-32"
                {...valueField}
                ref={(node) => {
                  valueRef(node);
                  value.current = node;
                }}
              />
              {unit === 'PERCENT' ? <span aria-hidden="true">%</span> : null}
            </div>
            {valueError ? (
              <p id={`${valueId}-error`} className="text-sm text-danger">
                {valueError}
              </p>
            ) : null}
            <p id={`${valueId}-helper`} aria-live="polite" className="min-h-5 text-sm text-muted">
              {helper
                ? helper.kind === 'pages'
                  ? t('helperPages', { count: helper.amount })
                  : t('helperPercent', { count: helper.amount })
                : null}
            </p>
            <ProgressBar valueBp={bp} label={t('barLabel')} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={dateId} className="text-sm font-medium">
              {t('dateField')}
            </label>
            <Input
              id={dateId}
              type="date"
              max={today}
              aria-invalid={dateError ? true : undefined}
              aria-describedby={dateError ? `${dateId}-error` : undefined}
              className="max-w-48"
              {...register('date')}
            />
            {dateError ? (
              <p id={`${dateId}-error`} className="text-sm text-danger">
                {dateError}
              </p>
            ) : null}
          </div>
          {saveError ? (
            <p role="alert" className="text-sm text-danger">
              {saveError}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              aria-disabled={pending}
              className={cn(focusRing, pending && 'opacity-50')}
              onClick={close}
            >
              {t('cancel')}
            </Button>
            {/* `aria-disabled`, not `disabled`: the pressed button keeps the focus while saving. */}
            <Button
              type="submit"
              aria-disabled={pending}
              className={cn(focusRing, pending && 'opacity-50')}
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
