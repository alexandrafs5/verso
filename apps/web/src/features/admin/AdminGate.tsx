'use client';

import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { useSession } from '@/lib/auth-client';

/**
 * Only the admin role sees the admin screens; everyone else gets the not-found page. The API
 * checks the role again on every request (SPEC 51).
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const { data, isPending, error, refetch } = useSession();

  if (isPending) {
    return (
      <div role="status" aria-busy="true" className="mx-auto w-full max-w-[880px] px-4 py-6">
        <span className="sr-only">{t('loading')}</span>
        <Skeleton className="h-10 w-64" />
      </div>
    );
  }
  if (error) {
    return (
      <ErrorState
        heading={t('errorTitle')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void refetch()}
      />
    );
  }
  if (data?.user.role !== 'ADMIN') notFound();
  return <>{children}</>;
}
