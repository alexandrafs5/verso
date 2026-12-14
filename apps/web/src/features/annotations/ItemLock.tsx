'use client';

import type { AnnotationType, VisibilitySource } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { LockToggle } from '@/components/verso';

type ItemLockProps = {
  effective: { visibility: 'PUBLIC' | 'PRIVATE'; source: VisibilitySource };
  /** Of the annotation the item is, or hangs from. */
  type: AnnotationType;
  /** Which item, e.g. "highlight: p. 80". */
  item: string;
  onToggle: () => void;
};

/** The lock of one highlight, bookmark or note, with where its value comes from (DESIGN). */
export function ItemLock({ effective, type, item, onToggle }: ItemLockProps) {
  const t = useTranslations('annotations.lock');
  const value = t(effective.visibility === 'PRIVATE' ? 'private' : 'public');
  const source = {
    ITEM: 'item',
    ANNOTATION: type === 'HIGHLIGHT' ? 'highlight' : 'bookmark',
    BOOK: 'book',
    USER: 'account',
  } as const;

  return (
    <LockToggle
      visibility={effective.visibility}
      label={value}
      accessibleName={`${value}, ${item}`}
      tooltip={t(source[effective.source], { value })}
      onToggle={onToggle}
    />
  );
}
