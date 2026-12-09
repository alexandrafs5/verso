'use client';

import { type TagColor, TAG_COLORS } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { CheckIcon } from '@/components/ui/icons';
import { TagDot } from '@/components/verso';
import { cn } from '@/lib/utils';

type ColorSwatchesProps = {
  id: string;
  label: string;
  value: TagColor;
  /** A save is running: the swatches stay focusable but a pick does nothing. */
  busy: boolean;
  onSelect: (color: TagColor) => void;
  onCancel: () => void;
};

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * The palette as a radio group. A pick saves at once, so the arrows only move the focus and
 * Enter, Space or a click choose.
 */
export function ColorSwatches({ id, label, value, busy, onSelect, onCancel }: ColorSwatchesProps) {
  const t = useTranslations('tagsPage.colors');
  const [focused, setFocused] = useState(TAG_COLORS.indexOf(value));
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    buttons.current[TAG_COLORS.indexOf(value)]?.focus();
    // Only when the palette opens.
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }
    const step = STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (focused + step + TAG_COLORS.length) % TAG_COLORS.length;
    buttons.current[next]?.focus();
  };

  return (
    <div id={id} role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {TAG_COLORS.map((color, index) => (
        <button
          key={color}
          ref={(element) => {
            buttons.current[index] = element;
          }}
          type="button"
          role="radio"
          aria-checked={color === value}
          aria-label={t(color)}
          aria-disabled={busy || undefined}
          tabIndex={index === focused ? 0 : -1}
          onFocus={() => setFocused(index)}
          onKeyDown={onKeyDown}
          onClick={() => onSelect(color)}
          className={cn(
            'relative inline-flex size-11 items-center justify-center rounded-(--radius-round) border-2 aria-disabled:opacity-50',
            color === value ? 'border-foreground' : 'border-transparent hover:border-border',
            focusRing,
          )}
        >
          <TagDot color={color} className="size-7" />
          {/* A shape, so the current color does not depend on the ring alone. */}
          {color === value ? (
            <span className="absolute inline-flex size-4 items-center justify-center rounded-(--radius-round) bg-raised text-foreground">
              <CheckIcon aria-hidden="true" />
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
