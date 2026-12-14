'use client';

import { GENRES, MANUAL_MAX_AUTHORS, MANUAL_MAX_GENRES } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import {
  type Control,
  Controller,
  type FieldErrors,
  type UseFormRegister,
  useFieldArray,
} from 'react-hook-form';
import { focusRing } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import { PlusIcon, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { languageName } from '@/features/works/edition-utils';
import { cn } from '@/lib/utils';
import type { ManualBookField, ManualBookFormValues } from './manual-book-form';

/** ISO 639-1 codes offered in the language field; names come from the browser in the UI language. */
const LANGUAGES = [
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'ca',
  'gl',
  'eu',
  'nl',
  'sv',
  'ru',
  'pl',
  'ja',
  'zh',
  'ar',
  'la',
] as const;

const SELECT_CLASS =
  'h-11 w-full rounded-(--radius-input) border border-border bg-surface px-3 text-base text-foreground md:pointer-fine:h-10 md:text-sm hover:border-muted focus-visible:border-ring';

type Errors = FieldErrors<ManualBookFormValues>;

export function FieldShell({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error: boolean, hint: boolean): string | undefined => {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
};

type TextFieldProps = {
  name: Exclude<ManualBookField, 'authors' | 'genres'>;
  label: string;
  register: UseFormRegister<ManualBookFormValues>;
  errors: Errors;
  errorText: (field: ManualBookField) => string | undefined;
  hint?: string;
  inputMode?: 'numeric' | 'decimal';
  /** Extra content under the error, e.g. the search link of a taken ISBN. */
  extra?: React.ReactNode;
};

export function TextField({
  name,
  label,
  register,
  errors,
  errorText,
  hint,
  inputMode,
  extra,
}: TextFieldProps) {
  const id = `manual-${name}`;
  const error = errorText(name);
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <Input
        id={id}
        inputMode={inputMode}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={describedBy(id, Boolean(error), Boolean(hint))}
        {...register(name)}
      />
      {extra}
    </FieldShell>
  );
}

export function AuthorsField({
  control,
  register,
  error,
}: {
  control: Control<ManualBookFormValues>;
  register: UseFormRegister<ManualBookFormValues>;
  error?: string;
}) {
  const t = useTranslations('manualBook');
  const { fields, append, remove } = useFieldArray({ control, name: 'authors' });
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium">{t('fields.authors')}</legend>
      {fields.map((field, index) => (
        <div key={field.id} className="flex items-center gap-2">
          <Input
            aria-label={t('authorN', { n: index + 1 })}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'manual-authors-error' : undefined}
            autoComplete="off"
            {...register(`authors.${index}.value`)}
          />
          {fields.length > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('removeAuthor', { n: index + 1 })}
              onClick={() => remove(index)}
            >
              <XIcon className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ))}
      {error ? (
        <p id="manual-authors-error" role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
      {fields.length < MANUAL_MAX_AUTHORS ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => append({ value: '' })}
        >
          <PlusIcon className="size-4" aria-hidden="true" />
          {t('addAuthor')}
        </Button>
      ) : null}
    </fieldset>
  );
}

export function GenresField({ control }: { control: Control<ManualBookFormValues> }) {
  const t = useTranslations();
  return (
    <Controller
      control={control}
      name="genres"
      render={({ field }) => {
        const full = field.value.length >= MANUAL_MAX_GENRES;
        return (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium">{t('manualBook.fields.genres')}</legend>
            <div className="flex flex-wrap gap-2">
              {GENRES.map(({ slug }) => {
                const on = field.value.includes(slug);
                return (
                  <button
                    key={slug}
                    type="button"
                    aria-pressed={on}
                    disabled={!on && full}
                    onClick={() =>
                      field.onChange(
                        on ? field.value.filter((s) => s !== slug) : [...field.value, slug],
                      )
                    }
                    className={cn(
                      'min-h-11 md:pointer-fine:min-h-9 rounded-(--radius-chip) border px-3 text-sm transition-colors duration-(--duration-fast) disabled:opacity-50',
                      on
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-border bg-surface text-foreground hover:bg-raised',
                      focusRing,
                    )}
                  >
                    {t(`genres.${slug}`)}
                  </button>
                );
              })}
            </div>
            <p className="text-[13px] text-muted">
              {t('manualBook.genresHint', { max: MANUAL_MAX_GENRES })}
            </p>
          </fieldset>
        );
      }}
    />
  );
}

export function LanguageField({
  register,
  error,
}: {
  register: UseFormRegister<ManualBookFormValues>;
  error?: string;
}) {
  const t = useTranslations('manualBook');
  const locale = useLocale();
  return (
    <FieldShell id="manual-language" label={t('fields.language')} error={error}>
      <select
        id="manual-language"
        className={SELECT_CLASS}
        aria-describedby={error ? 'manual-language-error' : undefined}
        {...register('language')}
      >
        <option value="">{t('languageNone')}</option>
        {LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {languageName(code, locale)}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}
