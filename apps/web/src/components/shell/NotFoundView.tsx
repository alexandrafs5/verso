'use client';

import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/verso';
import { useSession } from '@/lib/auth-client';
import { useDocumentTitle } from '@/lib/use-document-title';

/** The not-found content (SPEC 60). The caller provides the `<main>` around it. */
export function NotFoundView() {
  const t = useTranslations('notFound');
  const titles = useTranslations('titles');
  const { data, isPending } = useSession();
  useDocumentTitle(titles('notFound'));
  return (
    <EmptyState
      headingLevel="h1"
      heading={t('heading')}
      description={t('body')}
      // Waits for the session, so a signed-in reader never sees the visitor's link first.
      action={
        isPending
          ? undefined
          : data?.user
            ? { label: t('home'), href: '/home' }
            : { label: t('start'), href: '/' }
      }
    />
  );
}
