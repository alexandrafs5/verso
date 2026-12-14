import type { LogSessionBody, ProgressStyle } from '@verso/shared';
import { z } from 'zod';

/** What the modal can ask for: the unit of the number field and the page count behind it. */
export type ProgressScale = { unit: ProgressStyle; pageCount: number | null };

export type FormErrorKey =
  'valueRequired' | 'valueInvalid' | 'valueTooHigh' | 'dateRequired' | 'dateFuture';

/** A book without a page count is always percentage (DESIGN S9). */
export function effectiveUnit(style: ProgressStyle, pageCount: number | null): ProgressStyle {
  return style === 'PAGES' && pageCount !== null && pageCount > 0 ? 'PAGES' : 'PERCENT';
}

/** The largest number the field accepts: the last page, or 100 percent. */
export function maxValue({ unit, pageCount }: ProgressScale): number {
  return unit === 'PAGES' && pageCount !== null ? pageCount : 100;
}

/** Fields are typed text, so a half-typed number is an error, not NaN. */
export function logFormSchema(scale: ProgressScale, today: string) {
  const max = maxValue(scale);
  return z.object({
    value: z
      .string()
      .trim()
      .min(1, 'valueRequired' satisfies FormErrorKey)
      .regex(/^\d+$/, 'valueInvalid' satisfies FormErrorKey)
      .refine((value) => Number(value) <= max, 'valueTooHigh' satisfies FormErrorKey),
    date: z
      .string()
      .min(1, 'dateRequired' satisfies FormErrorKey)
      // YYYY-MM-DD strings sort like dates.
      .refine((date) => date <= today, 'dateFuture' satisfies FormErrorKey),
  });
}

/** The session body: a page, or whole percent as basis points. Exactly one, as the API wants. */
export function toLogBody(
  scale: ProgressScale,
  values: { value: string; date: string },
  today: string,
): LogSessionBody {
  const number = Number(values.value);
  const position = scale.unit === 'PAGES' ? { page: number } : { percentBp: number * 100 };
  // The API defaults to today in the user's time zone, so only a past day is sent.
  return values.date < today ? { ...position, localDate: values.date } : position;
}

/** Basis points of a typed value, or null while it is not a valid number. */
export function previewBp(scale: ProgressScale, value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const number = Number(value);
  if (number > maxValue(scale)) return null;
  if (scale.unit === 'PERCENT') return number * 100;
  const { pageCount } = scale;
  return pageCount ? Math.round((number / pageCount) * 10_000) : null;
}

export type Helper = { kind: 'pages' | 'percent'; amount: number } | null;

/** "+N since your last session": never below 0, nothing without a previous position. */
export function sessionHelper(
  scale: ProgressScale,
  value: string,
  current: { percentBp: number; currentPage: number | null },
): Helper {
  const bp = previewBp(scale, value);
  if (bp === null) return null;
  if (scale.unit === 'PAGES') {
    if (current.currentPage === null) return null;
    return { kind: 'pages', amount: Math.max(0, Number(value) - current.currentPage) };
  }
  if (current.percentBp === 0) return null;
  return { kind: 'percent', amount: Math.max(0, Math.round((bp - current.percentBp) / 100)) };
}
