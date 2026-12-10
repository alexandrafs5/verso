import { upsertGoalSchema } from '@verso/shared';

export type GoalHint =
  | { kind: 'empty' }
  | { kind: 'reached'; count: number }
  | { kind: 'pace'; count: number; days: number };

/** The valid target in a draft field, or null when it is empty or not a whole number 1 to 999. */
export function parseGoalDraft(draft: string): number | null {
  if (draft.trim() === '') return null;
  const parsed = upsertGoalSchema.safeParse({ targetBooks: Number(draft) });
  return parsed.success ? parsed.data.targetBooks : null;
}

/** Days after `today` (YYYY-MM-DD, in the user's time zone) until 31 December of that year. */
export function daysLeftInYear(today: string): number {
  const end = Date.UTC(Number(today.slice(0, 4)), 11, 31);
  return Math.round((end - Date.parse(today)) / 86_400_000);
}

/** The line under the number. */
export function goalHint(target: number | null, finished: number, daysLeft: number): GoalHint {
  if (target === null) return { kind: 'empty' };
  if (target <= finished) return { kind: 'reached', count: finished };
  const left = target - finished;
  return { kind: 'pace', count: left, days: Math.max(1, Math.round(daysLeft / left)) };
}
