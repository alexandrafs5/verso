'use client';

import type { EditionDto } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import type { Ref } from 'react';
import { focusRing } from '@/components/shell/nav';
import { cn } from '@/lib/utils';
import { languageName } from './edition-utils';

type EditionLineProps = {
  edition: EditionDto;
  /** Opens the edition selector. The button is hidden without it. */
  onChange?: () => void;
  /** Ref of the Change button, so the selector can return focus to it. */
  changeRef?: Ref<HTMLButtonElement>;
};

/** "Edition: Spanish · Cátedra · 1955 · 128 pages · Change". Null parts are omitted. */
export function EditionLine({ edition, onChange, changeRef }: EditionLineProps) {
  const t = useTranslations('work');
  const locale = useLocale();
  const details = [
    edition.language ? languageName(edition.language, locale) : null,
    edition.publisher,
    edition.publishYear === null ? null : String(edition.publishYear),
    edition.pageCount === null ? null : t('pages', { count: edition.pageCount }),
  ].filter((part): part is string => part !== null && part !== '');

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-muted">
      {details.length > 0 ? <p>{t('editionLine', { details: details.join(' · ') })}</p> : null}
      {details.length > 0 && onChange ? <span aria-hidden="true">·</span> : null}
      {onChange ? (
        <button
          ref={changeRef}
          type="button"
          onClick={onChange}
          className={cn(
            'inline-flex min-h-11 items-center rounded-sm font-medium text-accent-text hover:underline md:pointer-fine:min-h-0',
            focusRing,
          )}
        >
          {t('change')}
        </button>
      ) : null}
    </div>
  );
}
