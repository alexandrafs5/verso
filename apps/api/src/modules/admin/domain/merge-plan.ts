export type PlanReadingState = 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';

export interface PlanReading {
  id: string;
  number: number;
  state: PlanReadingState;
}

export interface PlanUserBook {
  id: string;
  readings: PlanReading[];
  hasReview: boolean;
  tagIds: string[];
}

/** One holder of the source work. `target` is that same user's UserBook on the target, if any. */
export interface MergeInput {
  userId: string;
  source: PlanUserBook;
  target: PlanUserBook | null;
}

export interface MovedReading {
  id: string;
  number: number;
  state: PlanReadingState;
}

export type UserMergePlan =
  | { kind: 'repoint'; userId: string; userBookId: string }
  | {
      kind: 'fold';
      userId: string;
      sourceUserBookId: string;
      targetUserBookId: string;
      /** Source readings with their new number (and state), in their old order. */
      readings: MovedReading[];
      /** True when the source review moves; false when it is dropped (target has one) or absent. */
      moveReview: boolean;
      dropReview: boolean;
      tagIdsToMove: string[];
    };

/**
 * What a merge does for one user (SPEC 51). A user without the target keeps their UserBook and it
 * points at the target. A user with both keeps the target UserBook and absorbs the source one.
 */
export function planUserMerge({ userId, source, target }: MergeInput): UserMergePlan {
  if (!target) return { kind: 'repoint', userId, userBookId: source.id };

  const targetMax = target.readings.reduce((max, r) => Math.max(max, r.number), 0);
  const targetHasOpen = target.readings.some((r) => r.state === 'IN_PROGRESS');
  const readings = [...source.readings]
    .sort((a, b) => a.number - b.number)
    .map((r, index) => ({
      id: r.id,
      number: targetMax + index + 1,
      // The partial unique index allows one open reading per UserBook.
      state: targetHasOpen && r.state === 'IN_PROGRESS' ? ('ABANDONED' as const) : r.state,
    }));

  const targetTags = new Set(target.tagIds);
  return {
    kind: 'fold',
    userId,
    sourceUserBookId: source.id,
    targetUserBookId: target.id,
    readings,
    moveReview: source.hasReview && !target.hasReview,
    dropReview: source.hasReview && target.hasReview,
    tagIdsToMove: source.tagIds.filter((id) => !targetTags.has(id)),
  };
}

/** A favorite of the source work follows to the target unless the user already favorites it. */
export function favoriteAction(userFavoritesTarget: boolean): 'repoint' | 'delete' {
  return userFavoritesTarget ? 'delete' : 'repoint';
}
