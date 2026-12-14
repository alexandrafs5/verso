'use client';

import type { WorkDetail } from '@verso/shared';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { BookTitleBlock } from './BookTitleBlock';
import { Synopsis } from './Synopsis';
import { DescriptionSource } from './DescriptionSource';

type WorkInfoProps = {
  work: WorkDetail;
  /** The description to show, already picked for the reader's language. */
  description: string | null;
  /** The add to library control, above the edition line (SPEC 20). */
  librarySlot?: ReactNode;
  /** The edition line, rendered by the page once editions are loaded. */
  editionSlot?: ReactNode;
};

export function WorkInfo({ work, description, librarySlot, editionSlot }: WorkInfoProps) {
  const t = useTranslations('work');

  return (
    <div className="flex min-w-0 flex-col gap-[22px]">
      <BookTitleBlock
        title={work.title}
        subtitle={work.subtitle}
        authors={work.authors}
        work={work}
      />
      {librarySlot}
      {editionSlot}
      {description ? (
        <div>
          <Synopsis
            className="max-w-[620px]"
            text={description}
            readMoreLabel={t('readMore')}
            readLessLabel={t('readLess')}
          />
          <DescriptionSource source={work.descriptionSource} />
        </div>
      ) : null}
    </div>
  );
}
