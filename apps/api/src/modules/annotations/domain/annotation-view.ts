import type {
  Annotation,
  AnnotationType,
  InheritableVisibility,
  Note,
  Visibility,
} from '@verso/shared';
import type { VisibilityResolver } from '../../social/index.js';

/** The levels above an item: its book, then the user's default. */
export type BookVisibility = { book: InheritableVisibility; userDefault: Visibility };

export type NoteRecord = {
  id: string;
  body: string;
  visibility: InheritableVisibility;
  createdAt: Date;
  updatedAt: Date;
};

export type AnnotationRecord = {
  id: string;
  type: AnnotationType;
  page: number | null;
  percentBp: number | null;
  text: string | null;
  visibility: InheritableVisibility;
  createdAt: Date;
  updatedAt: Date;
  notes: NoteRecord[];
};

/** What an item's own value resolves to, and what `INHERIT` would resolve to (SPEC 32). */
function visibilityState(
  resolver: VisibilityResolver,
  item: InheritableVisibility,
  context: BookVisibility,
  parentAnnotation?: InheritableVisibility,
) {
  const chain = { ...context, ...(parentAnnotation ? { parentAnnotation } : {}) };
  return {
    visibility: item,
    effective: resolver.resolve({ ...chain, item }),
    inherited: resolver.resolve({ ...chain, item: 'INHERIT' }),
  };
}

function toNote(
  note: NoteRecord,
  parent: InheritableVisibility,
  context: BookVisibility,
  resolver: VisibilityResolver,
): Note {
  return {
    id: note.id,
    body: note.body,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    ...visibilityState(resolver, note.visibility, context, parent),
  };
}

export function toAnnotation(
  record: AnnotationRecord,
  context: BookVisibility,
  resolver: VisibilityResolver,
): Annotation {
  return {
    id: record.id,
    type: record.type,
    page: record.page,
    percentBp: record.percentBp,
    text: record.text,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    notes: record.notes.map((note) => toNote(note, record.visibility, context, resolver)),
    ...visibilityState(resolver, record.visibility, context),
  };
}
