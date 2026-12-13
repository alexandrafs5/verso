'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/verso';
import { useSession } from '@/lib/auth-client';
import { useDocumentTitle } from '@/lib/use-document-title';

/** The not-found content (SPEC 60). The caller provides the `<main>` around it. */
export function NotFoundView() {
  const t = useTranslations('notFound');
  const titles = useTranslations('titles');
  const router = useRouter();
  const { data } = useSession();
  useDocumentTitle(titles('notFound'));
  return (
    <EmptyState
      headingLevel="h1"
      heading={t('heading')}
      description={t('body')}
      action={
        data?.user
          ? { label: t('home'), onClick: () => router.push('/home') }
          : { label: t('start'), onClick: () => router.push('/') }
      }
    />
  );
}
