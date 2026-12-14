import { describe, expect, it } from 'vitest';
import { favoriteAction, type PlanUserBook, planUserMerge } from './merge-plan';

const book = (over: Partial<PlanUserBook> & { id: string }): PlanUserBook => ({
  readings: [],
  hasReview: false,
  tagIds: [],
  ...over,
});

describe('planUserMerge', () => {
  it('repoints the UserBook of a user who does not hold the target', () => {
    const plan = planUserMerge({ userId: 'u1', source: book({ id: 's1' }), target: null });
    expect(plan).toEqual({ kind: 'repoint', userId: 'u1', userBookId: 's1' });
  });

  it('renumbers source readings after the target highest number, keeping their order', () => {
    const plan = planUserMerge({
      userId: 'u1',
      source: book({
        id: 's1',
        readings: [
          { id: 'r2', number: 2, state: 'FINISHED' },
          { id: 'r1', number: 1, state: 'FINISHED' },
        ],
      }),
      target: book({
        id: 't1',
        readings: [
          { id: 'x1', number: 1, state: 'FINISHED' },
          { id: 'x3', number: 3, state: 'FINISHED' },
        ],
      }),
    });
    expect(plan.kind === 'fold' && plan.readings).toEqual([
      { id: 'r1', number: 4, state: 'FINISHED' },
      { id: 'r2', number: 5, state: 'FINISHED' },
    ]);
  });

  it('abandons the source open reading when the target has one too', () => {
    const plan = planUserMerge({
      userId: 'u1',
      source: book({ id: 's1', readings: [{ id: 'r1', number: 1, state: 'IN_PROGRESS' }] }),
      target: book({ id: 't1', readings: [{ id: 'x1', number: 1, state: 'IN_PROGRESS' }] }),
    });
    expect(plan.kind === 'fold' && plan.readings[0]).toEqual({
      id: 'r1',
      number: 2,
      state: 'ABANDONED',
    });
  });

  it('keeps the source open reading open when the target has none', () => {
    const plan = planUserMerge({
      userId: 'u1',
      source: book({ id: 's1', readings: [{ id: 'r1', number: 1, state: 'IN_PROGRESS' }] }),
      target: book({ id: 't1', readings: [{ id: 'x1', number: 1, state: 'FINISHED' }] }),
    });
    expect(plan.kind === 'fold' && plan.readings[0]?.state).toBe('IN_PROGRESS');
  });

  it('numbers from 1 when the target has no readings', () => {
    const plan = planUserMerge({
      userId: 'u1',
      source: book({ id: 's1', readings: [{ id: 'r1', number: 7, state: 'FINISHED' }] }),
      target: book({ id: 't1' }),
    });
    expect(plan.kind === 'fold' && plan.readings[0]?.number).toBe(1);
  });

  it('moves the review only when the target has none, and drops it otherwise', () => {
    const only = planUserMerge({
      userId: 'u',
      source: book({ id: 's', hasReview: true }),
      target: book({ id: 't' }),
    });
    expect(only).toMatchObject({ moveReview: true, dropReview: false });

    const clash = planUserMerge({
      userId: 'u',
      source: book({ id: 's', hasReview: true }),
      target: book({ id: 't', hasReview: true }),
    });
    expect(clash).toMatchObject({ moveReview: false, dropReview: true });

    const none = planUserMerge({
      userId: 'u',
      source: book({ id: 's' }),
      target: book({ id: 't', hasReview: true }),
    });
    expect(none).toMatchObject({ moveReview: false, dropReview: false });
  });

  it('moves only the tags the target lacks', () => {
    const plan = planUserMerge({
      userId: 'u',
      source: book({ id: 's', tagIds: ['a', 'b', 'c'] }),
      target: book({ id: 't', tagIds: ['b'] }),
    });
    expect(plan.kind === 'fold' && plan.tagIdsToMove).toEqual(['a', 'c']);
  });
});

describe('favoriteAction', () => {
  it('repoints unless the user already favorites the target', () => {
    expect(favoriteAction(false)).toBe('repoint');
    expect(favoriteAction(true)).toBe('delete');
  });
});
