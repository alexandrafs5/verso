'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/verso';

/** An unknown username answers HTTP 404 with the same view the client shows (SPEC 46). */
export default function ProfileNotFound() {
  const t = useTranslations('profile');
  const router = useRouter();
  return (
    <EmptyState
      heading={t('notFoundHeading')}
      description={t('notFoundBody')}
      action={{ label: t('goHome'), onClick: () => router.push('/home') }}
    />
  );
}
