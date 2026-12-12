'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/verso';
import { useSession } from '@/lib/auth-client';

/** An unknown username answers HTTP 404 with the same view the client shows (SPEC 46). */
export default function ProfileNotFound() {
  const t = useTranslations('profile');
  const router = useRouter();
  const { data } = useSession();
  return (
    <EmptyState
      heading={t('notFoundHeading')}
      description={t('notFoundBody')}
      action={{ label: t('goHome'), onClick: () => router.push(data?.user ? '/home' : '/') }}
    />
  );
}
