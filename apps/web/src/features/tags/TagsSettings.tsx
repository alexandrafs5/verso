'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/verso';
import { CreateTagForm } from './CreateTagForm';
import { TagRow } from './TagRow';
import { useFocusAfterDelete } from './use-focus-after-delete';
import { useTags } from './use-tags';

/** S13 Settings, Tags section (SPEC 23). */
export function TagsSettings() {
  const t = useTranslations('tagsPage');

  return (
    <section aria-labelledby="tags-heading">
      <h2 id="tags-heading" className="font-serif text-[30px] leading-[1.15] font-medium">
        {t('title')}
      </h2>
      <p className="mt-1.5 mb-7 text-[15px] text-muted">{t('intro')}</p>
      <TagList />
    </section>
  );
}

function TagList() {
  const t = useTranslations('tagsPage');
  const tCommon = useTranslations('common');
  const tags = useTags();
  const createField = useRef<HTMLInputElement>(null);
  const focus = useFocusAfterDelete(tags.data?.items, createField);

  if (tags.isPending) {
    return (
      <>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="flex min-h-15.25 items-center gap-3 border-t border-border py-2"
          >
            <Skeleton className="size-7" />
            <Skeleton className="h-5 flex-1" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </>
    );
  }
  // A failed refresh keeps the tags already on screen.
  if (!tags.data) {
    return (
      <ErrorState
        heading={t('errorHeading')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void tags.refetch()}
      />
    );
  }

  const items = tags.data.items;
  return (
    <>
      {items.length === 0 ? (
        <EmptyState headingLevel="h3" heading={t('emptyHeading')} description={t('emptyBody')} />
      ) : (
        <ul ref={focus.list} aria-label={t('listLabel')}>
          {items.map((tag) => (
            <TagRow key={tag.id} tag={tag} onLeaveStart={focus.remember} />
          ))}
        </ul>
      )}
      <CreateTagForm tags={items} inputRef={createField} />
    </>
  );
}
