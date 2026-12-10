'use client';

import { cn } from '@/lib/utils';

type ChoiceRadiosProps<Value extends string> = {
  legend: string;
  name: string;
  /** Null while nothing is picked. */
  value: Value | null;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
  error?: string | null;
};

/** A labeled pair of radios drawn as a segmented control. */
export function ChoiceRadios<Value extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  error,
}: ChoiceRadiosProps<Value>) {
  return (
    <fieldset aria-describedby={error ? `${name}-error` : undefined} className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="inline-flex w-fit rounded-(--radius-button) border border-border bg-background p-0.5">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'inline-flex h-10 cursor-pointer items-center rounded-(--radius-chip) px-4 text-[13px] font-medium text-muted md:h-8',
              'has-checked:bg-raised has-checked:text-foreground has-checked:shadow-card',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
      {error ? (
        <p id={`${name}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
