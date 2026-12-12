import type { Me } from '@verso/shared';

export const TOTAL_STEPS = 8;

/** Keys of the `onboarding.steps` copy, in step order (DESIGN P3). */
export const STEP_KEYS = [
  'name',
  'photo',
  'bio',
  'rating',
  'progress',
  'privacy',
  'goal',
  'import',
] as const;
export type StepKey = (typeof STEP_KEYS)[number];

/** Photo, bio, yearly goal and Goodreads import can be skipped. */
export const OPTIONAL_STEPS: readonly number[] = [2, 3, 7, 8];

export const stepPath = (step: number): string => `/onboarding/${step}`;

export const isOptionalStep = (step: number): boolean => OPTIONAL_STEPS.includes(step);

/** Parses the `[step]` route segment: 1 to 8, else null. */
export function parseStep(raw: string): number | null {
  if (!/^[1-8]$/.test(raw)) return null;
  return Number(raw);
}

/**
 * The step is derived, not stored: the username is the only required step, so a resume lands on
 * step 1 when it is missing and on step 2 otherwise. Later steps have defaults.
 */
export function firstIncompleteStep(me: Pick<Me, 'username'>): number {
  return me.username ? 2 : 1;
}
