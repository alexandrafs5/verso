import { INHERITABLE_VISIBILITIES, VISIBILITIES } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { VisibilityResolver, type VisibilitySource } from './visibility-resolver.js';

const resolver = new VisibilityResolver();

// Every chain: three item values, four parent values (absent included), three book values, two defaults.
const chains = INHERITABLE_VISIBILITIES.flatMap((item) =>
  [undefined, ...INHERITABLE_VISIBILITIES].flatMap((parentAnnotation) =>
    INHERITABLE_VISIBILITIES.flatMap((book) =>
      VISIBILITIES.map((userDefault) => ({ item, parentAnnotation, book, userDefault })),
    ),
  ),
);

describe('VisibilityResolver', () => {
  it('covers all 72 combinations', () => {
    expect(chains).toHaveLength(72);
  });

  it.each(chains)(
    'item $item, parent $parentAnnotation, book $book, default $userDefault',
    (chain) => {
      let expected: { visibility: string; source: VisibilitySource };
      if (chain.item !== 'INHERIT') {
        expected = { visibility: chain.item, source: 'ITEM' };
      } else if (chain.parentAnnotation === 'PUBLIC' || chain.parentAnnotation === 'PRIVATE') {
        expected = { visibility: chain.parentAnnotation, source: 'ANNOTATION' };
      } else if (chain.book !== 'INHERIT') {
        expected = { visibility: chain.book, source: 'BOOK' };
      } else {
        expected = { visibility: chain.userDefault, source: 'USER' };
      }
      expect(resolver.resolve(chain)).toEqual(expected);
    },
  );

  it('lets a public note override its private highlight', () => {
    expect(
      resolver.resolve({
        item: 'PUBLIC',
        parentAnnotation: 'PRIVATE',
        book: 'PRIVATE',
        userDefault: 'PRIVATE',
      }),
    ).toEqual({ visibility: 'PUBLIC', source: 'ITEM' });
  });
});
