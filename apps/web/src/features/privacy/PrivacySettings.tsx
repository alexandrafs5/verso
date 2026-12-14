'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { UpdateSettingsInput } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { useMe, useUpdateSettings } from '@/features/me/use-me';
import { ChoiceGroup } from '@/features/onboarding/ChoiceGroup';
import { ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { HiddenBooks } from './HiddenBooks';

type Visibility = 'PUBLIC' | 'PRIVATE';

/** S13 Settings, Privacy section (SPEC 44): two instant-save choices and the hidden books. */
export function PrivacySettings() {
  const t = useTranslations('privacyPage');
  const tCommon = useTranslations('common');
  const me = useMe();
  const update = useUpdateSettings();
  const queryClient = useQueryClient();

  function save(change: UpdateSettingsInput) {
    if (update.isPending) return;
    update.mutate(change, {
      onSuccess: () => {
        toast.success(t('saved'));
        // A profile that turned public accepted its requests: the own profile header changes.
        void queryClient.invalidateQueries({ queryKey: queryKeys.profileRoot });
      },
      onError: (error) => {
        toast.error(
          error instanceof ApiError && error.code === 'RATE_LIMITED'
            ? tCommon('rateLimited')
            : t('saveError'),
        );
      },
    });
  }

  return (
    <section aria-labelledby="privacy-heading">
      <h2 id="privacy-heading" className="font-serif text-[30px] leading-[1.15] font-medium">
        {t('title')}
      </h2>
      <p className="mt-1.5 mb-7 text-[15px] leading-normal text-muted">{t('intro')}</p>
      {me.data ? (
        <div className="flex flex-col gap-8">
          <div>
            <ChoiceGroup<Visibility>
              label={t('profileLabel')}
              value={me.data.settings.profileVisibility}
              onChange={(value) => save({ profileVisibility: value })}
              disabled={update.isPending}

              choices={[
                {
                  value: 'PUBLIC',
                  title: t('profilePublic'),
                  description: t('profilePublicDescription'),
                },
                {
                  value: 'PRIVATE',
                  title: t('profilePrivate'),
                  description: t('profilePrivateDescription'),
                },
              ]}
            />
            <p className="mt-2 text-[13px] text-muted">{t('profileHint')}</p>
          </div>
          <ChoiceGroup<Visibility>
            label={t('annotationsLabel')}
            value={me.data.settings.defaultAnnotationVisibility}
            onChange={(value) => save({ defaultAnnotationVisibility: value })}
            disabled={update.isPending}

            choices={[
              {
                value: 'PUBLIC',
                title: t('annotationsPublic'),
                description: t('annotationsPublicDescription'),
              },
              {
                value: 'PRIVATE',
                title: t('annotationsPrivate'),
                description: t('annotationsPrivateDescription'),
              },
            ]}
          />
        </div>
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
          <Skeleton className="mt-8 h-[116px] w-full" />
        </div>
      )}
      <HiddenBooks />
    </section>
  );
}
