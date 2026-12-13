'use client';

import type { Me } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { useMe } from '@/features/me/use-me';

type SettingsSectionProps = {
  title: string;
  intro: string;
  /** Rendered once the account is loaded. */
  children: (me: Me) => ReactNode;
};

/** Heading of an S13 section, with the loading and error states of `GET /v1/me`. */
export function SettingsSection({ title, intro, children }: SettingsSectionProps) {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const me = useMe();
  const headingId = useId();

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="font-serif text-[30px] leading-[1.15] font-medium">
        {title}
      </h2>
      <p className="mt-1.5 mb-7 text-[15px] leading-normal text-muted">{intro}</p>
      {me.data ? (
        children(me.data)
      ) : me.isError ? (
        <ErrorState
          heading={t('errorHeading')}
          description={t('errorBody')}
          retryLabel={tCommon('retry')}
          onRetry={() => void me.refetch()}
        />
      ) : (
        <div>
          <p role="status" className="sr-only">
            {t('loading')}
          </p>
          <Skeleton className="h-[116px] w-full" />
          <Skeleton className="mt-8 h-11 w-full" />
          <Skeleton className="mt-4 h-11 w-full" />
        </div>
      )}
    </section>
  );
}
