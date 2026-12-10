import { upsertGoalSchema } from '@verso/shared';

export type GoalHint =
  | { kind: 'empty' }
  | { kind: 'reached'; count: number }
  | { kind: 'toGo'; count: number }
  | { kind: 'pace'; count: number; days: number };

/** The valid target in a draft field, or null when it is empty or not a whole number 1 to 999. */
export function parseGoalDraft(draft: string): number | null {
  if (draft.trim() === '') return null;
  const parsed = upsertGoalSchema.safeParse({ targetBooks: Number(draft) });
  return parsed.success ? parsed.data.targetBooks : null;
}

/**
 * The line under the number. `daysLeft` is the days after today until 31 December, or null when
 * the pace is unknown (the browser year differs from the goal year).
 */
export function goalHint(
  target: number | null,
  finished: number,
  daysLeft: number | null,
): GoalHint {
  if (target === null) return { kind: 'empty' };
  if (target <= finished) return { kind: 'reached', count: finished };
  const left = target - finished;
  if (daysLeft === null) return { kind: 'toGo', count: left };
  return { kind: 'pace', count: left, days: Math.max(1, Math.round(daysLeft / left)) };
}
