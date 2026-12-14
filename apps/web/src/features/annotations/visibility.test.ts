import type { Annotation } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { nextVisibility, withVisibility } from './visibility';

const inheritPrivate = {
  visibility: 'INHERIT',
  effective: { visibility: 'PRIVATE', source: 'BOOK' },
  inherited: { visibility: 'PRIVATE', source: 'BOOK' },
} as const;

const annotation = {
  ...inheritPrivate,
  notes: [{ id: 'n', ...inheritPrivate }],
} as unknown as Annotation;

describe('lock toggle', () => {
  it('flips the value, and goes back to inherit when that gives the same result', () => {
    expect(nextVisibility(inheritPrivate)).toBe('PUBLIC');
    expect(
      nextVisibility({
        ...inheritPrivate,
        visibility: 'PUBLIC',
        effective: { visibility: 'PUBLIC', source: 'ITEM' },
      }),
    ).toBe('INHERIT');
  });

  it('moves the notes that follow their annotation', () => {
    const open = withVisibility(annotation, 'PUBLIC');
    expect(open.effective).toEqual({ visibility: 'PUBLIC', source: 'ITEM' });
    expect(open.notes[0]?.effective).toEqual({ visibility: 'PUBLIC', source: 'ANNOTATION' });
    const closed = withVisibility(open, 'INHERIT');
    expect(closed.effective).toEqual(inheritPrivate.effective);
    expect(closed.notes[0]?.effective).toEqual(inheritPrivate.inherited);
  });

  it('changes one note alone', () => {
    const changed = withVisibility(annotation, 'PUBLIC', 'n');
    expect(changed.effective).toEqual(inheritPrivate.effective);
    expect(changed.notes[0]?.effective).toEqual({ visibility: 'PUBLIC', source: 'ITEM' });
  });
});
