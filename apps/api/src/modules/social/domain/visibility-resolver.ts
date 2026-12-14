import type { InheritableVisibility, Visibility } from '@verso/shared';

/** The level that decided the value, for "Private, inherited from this book". */
export type VisibilitySource = 'ITEM' | 'ANNOTATION' | 'BOOK' | 'USER';

export type ResolvedVisibility = { visibility: Visibility; source: VisibilitySource };

export type VisibilityChain = {
  item: InheritableVisibility;
  /** Only for a note. */
  parentAnnotation?: InheritableVisibility;
  book: InheritableVisibility;
  userDefault: Visibility;
};

export class VisibilityResolver {
  /** The first level that is not `INHERIT` wins. */
  resolve({ item, parentAnnotation, book, userDefault }: VisibilityChain): ResolvedVisibility {
    if (item !== 'INHERIT') return { visibility: item, source: 'ITEM' };
    if (parentAnnotation && parentAnnotation !== 'INHERIT') {
      return { visibility: parentAnnotation, source: 'ANNOTATION' };
    }
    if (book !== 'INHERIT') return { visibility: book, source: 'BOOK' };
    return { visibility: userDefault, source: 'USER' };
  }
}
