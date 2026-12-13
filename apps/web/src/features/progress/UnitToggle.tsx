'use client';

import type { ProgressStyle } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

type UnitToggleProps = {
  /** Radio group name: one per form. */
  name: string;
  value: ProgressStyle;
  onChange: (unit: ProgressStyle) => void;
};

/** Page or percentage (DESIGN S9). Hidden by the caller for a book without a page count. */
export function UnitToggle({ name, value, onChange }: UnitToggleProps) {
  const t = useTranslations('logProgress');
  return (
    <div
      role="radiogroup"
      aria-label={t('unitLabel')}
      className="inline-flex w-fit rounded-(--radius-button) border border-border bg-background p-0.5"
    >
      {(['PAGES', 'PERCENT'] as const).map((option) => (
        <label
          key={option}
          className={cn(
            'inline-flex h-10 cursor-pointer items-center rounded-(--radius-chip) px-4 text-[13px] font-medium text-muted md:pointer-fine:h-8',
            'has-checked:bg-raised has-checked:text-foreground has-checked:shadow-card',
            'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
          )}
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
            className="sr-only"
          />
          {option === 'PAGES' ? t('pages') : t('percent')}
        </label>
      ))}
    </div>
  );
}
