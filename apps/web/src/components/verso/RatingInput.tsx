'use client';

import { type KeyboardEvent, type MouseEvent, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { isStarStyle, Stars } from './RatingDisplay';
import type { RatingStyle } from './types';

const MAX = 100;
const STAR_SIZE = 36;

// Step in 0-100 points. Decimal 1-10 uses 10 (one whole point of the 10 scale); hundred uses 1.
const STEP: Record<RatingStyle, number> = {
  STARS_WHOLE: 20,
  STARS_HALF: 10,
  STARS_QUARTER: 5,
  DECIMAL_10: 10,
  HUNDRED: 1,
};

type RatingInputLabels = {
  clear: string;
  /** Accessible names of the two step buttons of the star picker. */
  decrease: string;
  increase: string;
  /** How to use the star picker, shown under it. */
  hint: string;
  /** Spoken value for the star picker; n is the star count (e.g. 2.5). */
  star: (n: number) => string;
  /** Accessible name of the star picker or the range slider. */
  slider: string;
  /** Accessible name of the numeric field. */
  field: string;
};

type RatingInputProps = {
  /** 0-100, or null when unrated. */
  value: number | null;
  style: RatingStyle;
  onChange: (value: number | null) => void;
  labels: RatingInputLabels;
  className?: string;
};

const clamp = (n: number) => Math.min(MAX, Math.max(0, n));

function formatField(value: number | null, style: RatingStyle): string {
  if (value === null) return '';
  return style === 'DECIMAL_10' ? (value / 10).toFixed(1) : String(value);
}

// Returns the 0-100 value for a typed string, null when empty, undefined when invalid.
function parseField(text: string, style: RatingStyle): number | null | undefined {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return undefined;
  const points = style === 'DECIMAL_10' ? Math.round(n * 10) : Math.round(n);
  return points >= 0 && points <= MAX ? points : undefined;
}

export function RatingInput({ value, style, onChange, labels, className }: RatingInputProps) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      {isStarStyle(style) ? (
        <StarPicker value={value} step={STEP[style]} onChange={onChange} labels={labels} />
      ) : (
        <NumericPicker value={value} style={style} onChange={onChange} labels={labels} />
      )}
      {value === null ? null : (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="inline-flex min-h-11 items-center rounded-sm text-[13px] text-muted hover:text-foreground md:pointer-fine:min-h-0"
        >
          {labels.clear}
        </button>
      )}
    </div>
  );
}

type PickerProps = Pick<RatingInputProps, 'value' | 'onChange' | 'labels'>;

const STEP_BUTTON =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-round) border border-border text-lg text-foreground hover:bg-surface aria-disabled:cursor-default aria-disabled:opacity-40 md:pointer-fine:size-8';

function StarPicker({ value, step, onChange, labels }: PickerProps & { step: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const atMin = value === null || value === 0;
  const atMax = value === MAX;

  const increase = () => onChange(clamp((value ?? 0) + step));
  const decrease = () => {
    if (value !== null) onChange(clamp(value - step));
  };

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const next = Math.max(step, Math.min(MAX, Math.ceil((fraction * MAX) / step) * step));
    onChange(next === value ? null : next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      increase();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      decrease();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      onChange(null);
    }
  }

  // aria-disabled, not disabled: a button that reaches the end keeps the keyboard focus.
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          type="button"
          aria-label={labels.decrease}
          aria-disabled={atMin}
          onClick={atMin ? undefined : decrease}
          className={STEP_BUTTON}
        >
          −
        </button>
        <div
          ref={ref}
          role="slider"
          tabIndex={0}
          aria-label={labels.slider}
          aria-describedby={hintId}
          aria-valuemin={0}
          aria-valuemax={MAX}
          aria-valuenow={value ?? 0}
          aria-valuetext={value === null ? undefined : labels.star(value / 20)}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          className="inline-flex min-h-11 cursor-pointer touch-manipulation items-center"
        >
          <Stars value={value ?? 0} size={STAR_SIZE} className="gap-1" />
        </div>
        <button
          type="button"
          aria-label={labels.increase}
          aria-disabled={atMax}
          onClick={atMax ? undefined : increase}
          className={STEP_BUTTON}
        >
          +
        </button>
        {value === null ? null : (
          <span aria-hidden="true" className="text-sm tabular-nums">
            {labels.star(value / 20)}
          </span>
        )}
      </div>
      <p id={hintId} className="m-0 text-[13px] text-muted">
        {labels.hint}
      </p>
    </div>
  );
}

function NumericPicker({ value, style, onChange, labels }: PickerProps & { style: RatingStyle }) {
  const [draft, setDraft] = useState(() => formatField(value, style));
  const [lastValue, setLastValue] = useState(value);

  // Follow external changes (clear, parent reset) without clobbering what the user is typing.
  if (value !== lastValue) {
    setLastValue(value);
    if (parseField(draft, style) !== value) setDraft(formatField(value, style));
  }

  const parsed = parseField(draft, style);

  return (
    <>
      <input
        type="range"
        min={0}
        max={MAX}
        step={style === 'DECIMAL_10' ? 10 : 1}
        value={value ?? 0}
        aria-label={labels.slider}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-40 accent-brass"
      />
      <Input
        type="text"
        inputMode="decimal"
        value={draft}
        aria-label={labels.field}
        aria-invalid={parsed === undefined}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const next = parseField(text, style);
          if (next !== undefined) onChange(next);
        }}
        className="w-20 tabular-nums"
      />
    </>
  );
}
