'use client';

import type { Annotation } from '@verso/shared';
import { CollapsibleText } from './CollapsibleText';
import { usePositionLabel } from './use-position-label';

/** One highlight or bookmark with its notes nested below (DESIGN S8). */
export function AnnotationItem({ annotation }: { annotation: Annotation }) {
  const position = usePositionLabel()(annotation);

  return (
    <article className="py-5">
      {annotation.type === 'HIGHLIGHT' ? (
        <blockquote className="border-l-2 border-brass pl-4 font-serif text-[20px] leading-snug break-words whitespace-pre-wrap italic">
          {annotation.text}
        </blockquote>
      ) : null}
      <p className="mt-2 text-sm text-muted">{position}</p>
      {annotation.notes.length > 0 ? (
        <ul className="mt-3 space-y-3 border-l border-border pl-4">
          {annotation.notes.map((note) => (
            <li key={note.id}>
              <CollapsibleText text={note.body} />
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
