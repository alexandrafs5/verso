'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId } from 'react';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { defaultPeriod, isDate, PERIOD_KINDS, type StatsPeriod } from './stats-period';

type PeriodProps = {
  period: StatsPeriod;
  today: string;
  years: number[];
  onChange: (period: StatsPeriod) => void;
};

/** The segmented control of the period. */
export function PeriodSelector({ period, today, onChange }: PeriodProps) {
  const t = useTranslations('stats.period');

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{t('label')}</legend>
      <div className="flex w-fit max-w-full flex-wrap rounded-(--radius-button) border border-border bg-surface p-0.5">
        {PERIOD_KINDS.map((kind) => (
          <label
            key={kind}
            className={cn(
              'inline-flex h-11 cursor-pointer items-center rounded-(--radius-chip) px-3 text-[13px] font-medium text-muted md:pointer-fine:h-9 md:px-3.5',
              'has-checked:bg-raised has-checked:text-foreground has-checked:shadow-card',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
            )}
          >
            <input
              type="radio"
              name="stats-period"
              checked={period.kind === kind}
              onChange={() => onChange(defaultPeriod(kind, today))}
              className="sr-only"
            />
            {t(kind)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The year, month or dates of the period. All time has none. */
export function PeriodFields({ period, today, years, onChange }: PeriodProps) {
  const t = useTranslations('stats');
  const locale = useLocale();
  const yearChoices = years.map((y) => ({ value: String(y), label: String(y) }));

  if (period.kind === 'all') return null;

  if (period.kind === 'year') {
    return (
      <Row>
        <Choice
          label={t('yearField')}
          value={String(period.year)}
          options={yearChoices}
          onChange={(value) => onChange({ kind: 'year', year: Number(value) })}
        />
      </Row>
    );
  }

  if (period.kind === 'month') {
    const [year = 0, month = 1] = period.month.split('-').map(Number);
    const current = today.slice(0, 7);
    const set = (y: number, m: number) => {
      // The current year has no month after the current one.
      const value = `${y}-${String(m).padStart(2, '0')}`;
      onChange({ kind: 'month', month: value > current ? current : value });
    };
    const name = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
    const months = year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) : 12;
    return (
      <Row>
        <Choice
          label={t('monthField')}
          value={String(month)}
          options={Array.from({ length: months }, (_, i) => ({
            value: String(i + 1),
            label: capitalize(name.format(new Date(Date.UTC(year, i, 1))), locale),
          }))}
          onChange={(value) => set(year, Number(value))}
        />
        <Choice
          label={t('yearField')}
          value={String(year)}
          options={yearChoices}
          onChange={(value) => set(Number(value), month)}
        />
      </Row>
    );
  }

  const { from, to } = period;
  const error = !from || !to ? t('rangeMissing') : from > to ? t('rangeOrder') : null;
  return (
    <Row>
      {(['from', 'to'] as const).map((field) => (
        <label key={field} className="grid gap-1.5 text-[13px] text-muted">
          {t(field)}
          <Input
            type="date"
            defaultValue={period[field]}
            max={today}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'stats-range-error' : undefined}
            // A year being typed passes through values like 0002: wait for a real date.
            onChange={({ target }) => {
              if (target.value === '' || isDate(target.value, today)) {
                onChange({ ...period, [field]: target.value });
              }
            }}
            // A date that was never accepted does not stay on screen.
            onBlur={({ target }) => {
              if (target.value !== period[field]) target.value = period[field];
            }}
            className="w-44 text-foreground"
          />
        </label>
      ))}
      {error ? (
        <p id="stats-range-error" role="alert" className="pb-2.5 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </Row>
  );
}

/** Spanish writes month names in lowercase; alone in a field they take a capital. */
const capitalize = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-end gap-3">{children}</div>;
}

type ChoiceProps = {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
};

function Choice({ label, value, options, onChange }: ChoiceProps) {
  const id = useId();
  return (
    <div className="grid w-40 gap-1.5">
      <label htmlFor={id} className="text-[13px] text-muted">
        {label}
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
