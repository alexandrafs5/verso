'use client';

import { useTranslations } from 'next-intl';
import { LockIcon } from '@/components/ui/icons';

/** What a viewer without access sees in place of the tabs (DESIGN S11). */
export function PrivateNotice() {
  const t = useTranslations('profile');
  return (
    <section
      aria-labelledby="profile-private"
      className="mx-auto mt-12 flex max-w-[600px] flex-col items-center gap-2 px-4 py-10 text-center"
    >
      <LockIcon aria-hidden="true" width={28} height={28} className="text-muted" />
      <h2 id="profile-private" className="text-[26px] leading-tight">
        {t('private')}
      </h2>
      <p className="text-[15px] text-muted">{t('privateBody')}</p>
    </section>
  );
}
