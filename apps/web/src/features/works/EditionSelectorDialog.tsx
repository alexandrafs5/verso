'use client';

import { type EditionDto, pickCoverTone } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type RefObject, useState } from 'react';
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
import { BookCover } from '@/components/verso';
import { cn } from '@/lib/utils';
import { languageName } from './edition-utils';

type EditionSelectorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editions: EditionDto[];
  /** Ref of the edition currently selected on S3. */
  selectedRef: string;
  onSelect: (ref: string) => void;
  /** Focus goes back here on close. The opener sits outside the dialog, so Radix cannot do it. */
  returnFocusRef: RefObject<HTMLElement | null>;
  /** The book is in the library, so the choice is saved. */
  saves?: boolean;
  /** Where the reader is, to show how it converts to another edition. */
  progress?: { percentBp: number; currentPage: number | null; pageCount: number | null } | null;
};

/** Distinct non-null languages, in order of first appearance. */
export function editionLanguages(editions: readonly EditionDto[]): string[] {
  return [...new Set(editions.flatMap((edition) => (edition.language ? [edition.language] : [])))];
}

function EditionList({
  editions,
  selectedRef,
  pickedRef,
  onPick,
}: Pick<EditionSelectorDialogProps, 'editions' | 'selectedRef'> & {
  pickedRef: string;
  onPick: (ref: string) => void;
}) {
  const t = useTranslations('editions');
  const locale = useLocale();
  // The list is unmounted when the dialog closes, so the filter resets on every open.
  const [language, setLanguage] = useState<string | null>(null);

  const languages = editionLanguages(editions);
  const visible = language ? editions.filter((edition) => edition.language === language) : editions;
  // A single language makes the filter pointless, so the chips are hidden.
  const showChips = languages.length > 1;

  return (
    <>
      {showChips ? (
        <div role="group" aria-label={t('languageFilter')} className="flex flex-wrap gap-2">
          {[null, ...languages].map((code) => (
            <button
              key={code ?? 'all'}
              type="button"
              aria-pressed={language === code}
              onClick={() => setLanguage(code)}
              className={cn(
                'inline-flex min-h-11 min-w-11 items-center justify-center rounded-(--radius-chip) border px-2.5 text-[13px] text-foreground md:pointer-fine:min-h-[30px]',
                language === code
                  ? 'border-foreground bg-surface'
                  : 'border-border bg-transparent hover:border-muted',
                focusRing,
              )}
            >
              {code === null ? t('allLanguages') : languageName(code, locale)}
            </button>
          ))}
        </div>
      ) : null}

      <ul className="flex flex-col gap-2">
        {visible.map((edition) => {
          const selected = edition.ref === selectedRef;
          const line1 = [
            edition.language ? languageName(edition.language, locale) : null,
            edition.publisher,
            edition.publishYear === null ? null : String(edition.publishYear),
          ].filter((part): part is string => part !== null && part !== '');
          const line2 = [
            edition.pageCount === null ? null : t('pages', { count: edition.pageCount }),
            t(`formats.${edition.format}`),
            (edition.isbn13 ?? edition.isbn10)
              ? t('isbn', { isbn: (edition.isbn13 ?? edition.isbn10) as string })
              : null,
          ].filter((part): part is string => part !== null);

          return (
            <li key={edition.ref}>
              <button
                type="button"
                aria-current={selected ? 'true' : undefined}
                aria-pressed={edition.ref === pickedRef}
                onClick={() => onPick(edition.ref)}
                className={cn(
                  'flex min-h-11 w-full items-center gap-3.5 rounded-(--radius-button) border px-3 py-3.5 text-left',
                  edition.ref === pickedRef
                    ? 'border-foreground bg-surface'
                    : 'border-border hover:border-muted',
                  focusRing,
                )}
              >
                <BookCover
                  size="sm"
                  title={edition.title}
                  coverUrl={edition.coverUrl}
                  coverAlt={t('coverAlt', { title: edition.title })}
                  tone={pickCoverTone(edition.title)}
                />
                <span className="min-w-0 flex-1">
                  {line1.length > 0 ? (
                    <span className="block text-sm font-medium break-words text-foreground">
                      {line1.join(' · ')}
                    </span>
                  ) : null}
                  <span className="mt-[3px] block text-xs break-words text-muted tabular-nums">
                    {line2.join(' · ')}
                  </span>
                </span>
                {selected ? (
                  <span className="shrink-0 rounded-(--radius-chip) border border-border px-2 py-0.5 text-xs text-muted">
                    {t('selected')}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The converted position, as "p. 140 of 280 (50%) → p. 83 of 166". */
function conversion(
  progress: EditionSelectorDialogProps['progress'],
  current: EditionDto | undefined,
  picked: EditionDto | undefined,
) {
  if (!progress || progress.currentPage === null || progress.pageCount === null) return null;
  if (!current || !picked || !picked.pageCount || progress.pageCount === picked.pageCount) {
    return null;
  }
  const percent = Math.round(progress.percentBp / 100);
  return {
    from: { page: progress.currentPage, total: progress.pageCount, percent },
    to: {
      page: Math.round((progress.percentBp / 10000) * picked.pageCount),
      total: picked.pageCount,
    },
  };
}

function EditionDialogBody({
  editions,
  selectedRef,
  onSelect,
  onOpenChange,
  saves,
  progress,
}: Omit<EditionSelectorDialogProps, 'open' | 'returnFocusRef'>) {
  const t = useTranslations('editions');
  const [pickedRef, setPickedRef] = useState(selectedRef);
  const converted = saves
    ? conversion(
        progress,
        editions.find((edition) => edition.ref === selectedRef),
        editions.find((edition) => edition.ref === pickedRef),
      )
    : null;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogDescription>{t(saves ? 'descriptionSaved' : 'description')}</DialogDescription>
      </DialogHeader>
      {/* Only the list scrolls: with many editions the footer stays in view. The padding keeps focus rings from being clipped. */}
      <div
        data-testid="edition-scroll"
        className="-m-1 flex min-h-32 flex-1 flex-col gap-5 overflow-y-auto p-1"
      >
        <EditionList
          editions={editions}
          selectedRef={selectedRef}
          pickedRef={pickedRef}
          onPick={setPickedRef}
        />
      </div>
      {converted ? (
        <p
          role="status"
          className="rounded-(--radius-button) border border-border bg-surface px-3.5 py-3 text-sm leading-[22px] tabular-nums"
        >
          {t('convertNote', {
            from: t('position', converted.from),
            to: t('positionTo', converted.to),
          })}
        </p>
      ) : null}
      <DialogFooter className="flex-row justify-end">
        <Button
          type="button"
          variant="secondary"
          className="bg-transparent"
          onClick={() => onOpenChange(false)}
        >
          {t('cancel')}
        </Button>
        <Button
          type="button"
          aria-disabled={pickedRef === selectedRef}
          className={cn(pickedRef === selectedRef && 'opacity-45', focusRing)}
          onClick={() => {
            if (pickedRef === selectedRef) return;
            onSelect(pickedRef);
            onOpenChange(false);
          }}
        >
          {t('confirm')}
        </Button>
      </DialogFooter>
    </>
  );
}

/** S4. The page decides what a choice does: show the edition, and save it for a library book. */
export function EditionSelectorDialog({
  open,
  onOpenChange,
  returnFocusRef,
  ...body
}: EditionSelectorDialogProps) {
  const t = useTranslations('editions');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t('close')}
        className="flex max-w-xl flex-col"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <EditionDialogBody onOpenChange={onOpenChange} {...body} />
      </DialogContent>
    </Dialog>
  );
}
