import type { Annotation, InheritableVisibility, Note, Visibility } from '@verso/shared';

type VisibilityState = Pick<Annotation, 'visibility' | 'effective' | 'inherited'>;

/** The value one click on the lock sends: `INHERIT` when it already gives the wanted result. */
export function nextVisibility({ effective, inherited }: VisibilityState): InheritableVisibility {
  const next: Visibility = effective.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
  return next === inherited.visibility ? 'INHERIT' : next;
}

/** The item as it will look once the server saves `visibility`. */
function applied<T extends VisibilityState>(item: T, visibility: InheritableVisibility): T {
  return {
    ...item,
    visibility,
    effective: visibility === 'INHERIT' ? item.inherited : { visibility, source: 'ITEM' as const },
  };
}

/** An annotation with one lock changed: its own, or one of its notes. */
export function withVisibility(
  annotation: Annotation,
  visibility: InheritableVisibility,
  noteId?: string,
): Annotation {
  if (noteId !== undefined) {
    return {
      ...annotation,
      notes: annotation.notes.map((note) =>
        note.id === noteId ? applied(note, visibility) : note,
      ),
    };
  }
  const changed = applied(annotation, visibility);
  // A note with no value of its own follows its annotation, else what is above it.
  const inheritedByNotes =
    visibility === 'INHERIT' ? annotation.inherited : { visibility, source: 'ANNOTATION' as const };
  return {
    ...changed,
    notes: annotation.notes.map((note: Note) => ({
      ...note,
      inherited: inheritedByNotes,
      effective: note.visibility === 'INHERIT' ? inheritedByNotes : note.effective,
    })),
  };
}
