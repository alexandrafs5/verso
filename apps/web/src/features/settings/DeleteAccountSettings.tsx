'use client';

import { useQueryClient, useMutation } from '@tanstack/react-query';
import type { Me } from '@verso/shared';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthAlert, linkClass } from '@/features/auth/AuthFormParts';
import { signOutAndLeave } from '@/features/auth/sign-out';
import { useRestoreFocus } from '@/features/auth/use-restore-focus';
import { api, ApiError } from '@/lib/api-client';
import { SettingsSection } from './SettingsSection';

const REMOVED = ['library', 'sessions', 'notes', 'followers', 'manual'] as const;

function DeleteForm({ me }: { me: Me }) {
  const t = useTranslations('deleteAccount');
  const tCommon = useTranslations('common');
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState('');
  const username = me.username ?? '';
  const matches = username !== '' && typed.trim().toLowerCase() === username.toLowerCase();

  const remove = useMutation({
    mutationFn: () => api.delete('/api/v1/me', { body: { username: typed.trim() } }),
    onSuccess: async () => {
      queryClient.clear();
      // A full page load: nothing of the old account stays in memory.
      await signOutAndLeave('/');
    },
  });
  // After success the page leaves: the button stays off until then.
  const busy = remove.isPending || remove.isSuccess;
  useRestoreFocus(remove.isPending);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (matches && !busy) remove.mutate();
  }

  const limited = remove.error instanceof ApiError && remove.error.code === 'RATE_LIMITED';

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="m-0 text-[15px]">{t('removedIntro')}</p>
        <ul className="mt-2 mb-0 list-disc pl-5 text-[15px] text-muted">
          {REMOVED.map((item) => (
            <li key={item}>{t(`removed.${item}`)}</li>
          ))}
        </ul>
        <p className="mt-3 mb-0 text-[15px] font-medium">{t('irreversible')}</p>
        <p className="mt-2 mb-0 text-[15px]">
          <Link href="/settings/data" className={linkClass}>
            {t('exportFirst')}
          </Link>
        </p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col items-start gap-4">
        <div className="flex w-full flex-col gap-1.5">
          <label htmlFor="delete-confirm" className="text-[13px] font-medium wrap-anywhere">
            {t('confirmLabel', { username })}
          </label>
          <Input
            id="delete-confirm"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={typed}
            disabled={busy}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        {remove.isError ? (
          <AuthAlert tone="error">{limited ? tCommon('rateLimited') : t('failed')}</AuthAlert>
        ) : null}
        <Button type="submit" variant="destructive" disabled={!matches || busy}>
          {busy ? t('deleting') : t('submit')}
        </Button>
      </form>
    </div>
  );
}

/** S13 Settings, Delete account section (SPEC 59). */
export function DeleteAccountSettings() {
  const t = useTranslations('deleteAccount');
  return (
    <SettingsSection title={t('title')} intro={t('intro')}>
      {(me) => <DeleteForm me={me} />}
    </SettingsSection>
  );
}
