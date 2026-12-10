import {
  type Annotation,
  ANNOTATION_TEXT_MAX,
  NOTE_BODY_MAX,
  type ProgressStyle,
} from '@verso/shared';
import { z } from 'zod';
import { effectiveUnit, maxValue, type ProgressScale } from '@/features/progress/progress-form';

export type AnnotationErrorKey =
  | 'valueRequired'
  | 'valueInvalid'
  | 'valueTooHigh'
  | 'textRequired'
  | 'noteRequired'
  | 'textTooLong';

/** The position a form starts on: the unit and the typed number. */
export type StartPosition = { unit: ProgressStyle; value: string };

/**
 * Where the reader is now: no number when the book has no progress. A book that is not being read
 * has none, so the unit is then the user's default.
 */
export function currentPosition(
  pageCount: number | null,
  progress: { percentBp: number; currentPage: number | null; style: ProgressStyle } | null,
  defaultStyle: ProgressStyle = 'PAGES',
): StartPosition {
  const unit = effectiveUnit(progress?.style ?? defaultStyle, pageCount);
  if (!progress) return { unit, value: '' };
  const value = unit === 'PAGES' ? progress.currentPage : Math.round(progress.percentBp / 100);
  return { unit, value: value === null ? '' : String(value) };
}

/** The position of a saved item, in pages when it has one. */
export function savedPosition(
  pageCount: number | null,
  { page, percentBp }: Pick<Annotation, 'page' | 'percentBp'>,
): StartPosition {
  return page !== null && pageCount !== null
    ? { unit: 'PAGES', value: String(page) }
    : { unit: 'PERCENT', value: String(Math.round((percentBp ?? 0) / 100)) };
}

export function annotationFormSchema(scale: ProgressScale, withText: boolean) {
  const max = maxValue(scale);
  return z.object({
    text: withText
      ? z
          .string()
          .trim()
          .min(1, 'textRequired' satisfies AnnotationErrorKey)
          .max(ANNOTATION_TEXT_MAX, 'textTooLong' satisfies AnnotationErrorKey)
      : z.string(),
    value: z
      .string()
      .trim()
      .min(1, 'valueRequired' satisfies AnnotationErrorKey)
      .regex(/^\d+$/, 'valueInvalid' satisfies AnnotationErrorKey)
      .refine((value) => Number(value) <= max, 'valueTooHigh' satisfies AnnotationErrorKey),
  });
}

export const noteFormSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'noteRequired' satisfies AnnotationErrorKey)
    .max(NOTE_BODY_MAX, 'textTooLong' satisfies AnnotationErrorKey),
});

/** A page, or whole percent as basis points. */
export function toPosition(unit: ProgressStyle, value: string) {
  const number = Number(value);
  return unit === 'PAGES' ? { page: number } : { percentBp: number * 100 };
}
