'use client';

import type { Tag } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { TagDot } from '@/components/verso';

export function TagRow({ tag }: { tag: Tag }) {
  const t = useTranslations('plurals');

  return (
    <li className="flex min-h-14 items-center gap-3 border-t border-border py-2">
      <TagDot color={tag.color} />
      <span className="min-w-0 flex-1 truncate">{tag.name}</span>
      <span className="text-sm whitespace-nowrap text-muted tabular-nums">
        {t('books', { count: tag.bookCount })}
      </span>
    </li>
  );
}
