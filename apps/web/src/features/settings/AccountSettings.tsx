'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { emailOnlySchema, type Me, resetPasswordSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { AuthAlert, AuthField, fieldA11y } from '@/features/auth/AuthFormParts';
import { PasswordField } from '@/features/auth/PasswordField';
import { PasswordStrength } from '@/features/auth/PasswordStrength';
import { useRestoreFocus } from '@/features/auth/use-restore-focus';
import { validationKey } from '@/features/auth/validation-messages';
import { authClient } from '@/lib/auth-client';
import { queryKeys } from '@/lib/query-keys';
import { type AccountErrorKey, accountErrorKey } from './account-errors';
import { SettingsSection } from './SettingsSection';

const ACCOUNT_PATH = '/settings/account';

/** Runs a Better Auth call. It answers `{ error }` or throws when the request never arrived. */
async function authError(call: () => Promise<{ error: unknown }>): Promise<AccountErrorKey | null> {
  try {
    const { error } = await call();
    return error ? accountErrorKey(error) : null;
  } catch (error) {
    return accountErrorKey(error);
  }
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-4 border-t border-border pt-6">
      <h3 className="font-serif text-[22px] font-medium">{title}</h3>
      {children}
    </div>
  );
}

function EmailBlock({ me }: { me: Me }) {
  const t = useTranslations('accountSettings');
  const tAuth = useTranslations('auth');
  const {
    register,
    handleSubmit,
    reset,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(emailOnlySchema), defaultValues: { email: '' } });
  const [failure, setFailure] = useState<AccountErrorKey | null>(null);
  const [sent, setSent] = useState(false);
  useRestoreFocus(isSubmitting);

  const onSubmit = handleSubmit(async ({ email }) => {
    setFailure(null);
    setSent(false);
    if (email === me.email.toLowerCase()) {
      setFailure('sameEmail');
      return;
    }
    const error = await authError(() =>
      authClient.changeEmail({ newEmail: email, callbackURL: `${ACCOUNT_PATH}?emailLink=1` }),
    );
    if (error) {
      setFailure(error);
      return;
    }
    setSent(true);
    reset();
  });

  const emailKey = validationKey('email', errors.email?.type, getValues('email'));

  return (
    <Block title={t('emailHeading')}>
      <p className="m-0 text-[15px] wrap-anywhere">{t('currentEmail', { email: me.email })}</p>
      <form noValidate onSubmit={onSubmit} className="flex w-full flex-col items-start gap-4">
        <div className="w-full">
          <AuthField
            id="new-email"
            label={t('newEmail')}
            error={emailKey && tAuth(`validation.${emailKey}`)}
          >
            <Input
              {...fieldA11y('new-email', Boolean(emailKey))}
              type="email"
              autoComplete="email"
              disabled={isSubmitting}
              {...register('email')}
            />
          </AuthField>
        </div>
        {failure ? <AuthAlert tone="error">{t(`errors.${failure}`)}</AuthAlert> : null}
        {sent ? <AuthAlert tone="info">{t('emailSent', { email: me.email })}</AuthAlert> : null}
        <Button type="submit" variant="secondary" disabled={isSubmitting}>
          {t('changeEmail')}
        </Button>
      </form>
    </Block>
  );
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    password: resetPasswordSchema.shape.password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'] });

function ChangePassword() {
  const t = useTranslations('accountSettings');
  const tAuth = useTranslations('auth');
  const {
    register,
    handleSubmit,
    reset,
    watch,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', password: '', confirmPassword: '' },
  });
  const [failure, setFailure] = useState<AccountErrorKey | null>(null);
  useRestoreFocus(isSubmitting);

  const onSubmit = handleSubmit(async ({ currentPassword, password }) => {
    setFailure(null);
    const error = await authError(() =>
      authClient.changePassword({
        currentPassword,
        newPassword: password,
        revokeOtherSessions: true,
      }),
    );
    if (error) {
      setFailure(error);
      return;
    }
    reset();
    toast.success(t('passwordChanged'));
  });

  const passwordKey = validationKey('password', errors.password?.type, getValues('password'));
  const confirmKey = validationKey(
    'confirmPassword',
    errors.confirmPassword?.type,
    getValues('confirmPassword'),
  );

  return (
    <form noValidate onSubmit={onSubmit} className="flex w-full flex-col items-start gap-4">
      <div className="w-full">
        <AuthField
          id="current-password"
          label={t('currentPassword')}
          error={
            errors.currentPassword
              ? t('currentPasswordRequired')
              : failure === 'wrongPassword'
                ? t('errors.wrongPassword')
                : undefined
          }
        >
          <PasswordField
            {...fieldA11y(
              'current-password',
              Boolean(errors.currentPassword) || failure === 'wrongPassword',
            )}
            autoComplete="current-password"
            disabled={isSubmitting}
            {...register('currentPassword', { onChange: () => setFailure(null) })}
          />
        </AuthField>
      </div>
      <div className="w-full">
        <AuthField
          id="new-password"
          label={tAuth('resetPassword.newPassword')}
          error={passwordKey && tAuth(`validation.${passwordKey}`)}
        >
          <PasswordField
            {...fieldA11y('new-password', Boolean(passwordKey))}
            aria-describedby={
              passwordKey ? 'new-password-strength new-password-error' : 'new-password-strength'
            }
            autoComplete="new-password"
            disabled={isSubmitting}
            {...register('password')}
          />
          <PasswordStrength id="new-password-strength" password={watch('password')} />
        </AuthField>
      </div>
      <div className="w-full">
        <AuthField
          id="confirm-password"
          label={tAuth('resetPassword.confirmPassword')}
          error={confirmKey && tAuth(`validation.${confirmKey}`)}
        >
          <PasswordField
            {...fieldA11y('confirm-password', Boolean(confirmKey))}
            autoComplete="new-password"
            disabled={isSubmitting}
            {...register('confirmPassword')}
          />
        </AuthField>
      </div>
      {failure && failure !== 'wrongPassword' ? (
        <AuthAlert tone="error">{t(`errors.${failure}`)}</AuthAlert>
      ) : null}
      <Button type="submit" variant="secondary" disabled={isSubmitting}>
        {t('changePassword')}
      </Button>
    </form>
  );
}

/** A Google account without a password sets one through the reset link (SPEC 59). */
function SetPassword({ email }: { email: string }) {
  const t = useTranslations('accountSettings');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<AccountErrorKey | null>(null);

  async function send() {
    setBusy(true);
    setFailure(null);
    const error = await authError(() =>
      authClient.requestPasswordReset({ email, redirectTo: '/reset-password' }),
    );
    setBusy(false);
    if (error) setFailure(error);
    else toast.success(t('checkInbox'));
  }

  return (
    <>
      <p className="m-0 text-[15px] text-muted">{t('noPassword')}</p>
      {failure ? <AuthAlert tone="error">{t(`errors.${failure}`)}</AuthAlert> : null}
      <Button type="button" variant="secondary" disabled={busy} onClick={() => void send()}>
        {t('emailLink')}
      </Button>
    </>
  );
}

function GoogleBlock({ accountId, onlyMethod }: { accountId?: string; onlyMethod: boolean }) {
  const t = useTranslations('accountSettings');
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<AccountErrorKey | null>(null);

  async function link() {
    setBusy(true);
    setFailure(null);
    // On success the browser leaves for Google.
    const error = await authError(() =>
      authClient.linkSocial({
        provider: 'google',
        callbackURL: ACCOUNT_PATH,
        errorCallbackURL: `${ACCOUNT_PATH}?linkError=1`,
      }),
    );
    if (error) {
      setFailure(error);
      setBusy(false);
    }
  }

  async function unlink(id: string) {
    setBusy(true);
    setFailure(null);
    const error = await authError(() => authClient.unlinkAccount({ accountId: id }));
    setBusy(false);
    if (error) {
      setFailure(error);
      return;
    }
    toast.success(t('googleUnlinked'));
    await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
  }

  return (
    <Block title={t('googleHeading')}>
      <p id="google-state" className="m-0 text-[15px] text-muted">
        {accountId ? t('googleLinked') : t('googleNotLinked')}
        {accountId && onlyMethod ? ` ${t('googleOnlyMethod')}` : ''}
      </p>
      {failure ? <AuthAlert tone="error">{t(`errors.${failure}`)}</AuthAlert> : null}
      {accountId ? (
        <Button
          type="button"
          variant="secondary"
          disabled={busy || onlyMethod}
          aria-describedby="google-state"
          onClick={() => void unlink(accountId)}
        >
          {t('unlinkGoogle')}
        </Button>
      ) : (
        <Button type="button" variant="secondary" disabled={busy} onClick={() => void link()}>
          {t('linkGoogle')}
        </Button>
      )}
    </Block>
  );
}

function SignInMethods({ me }: { me: Me }) {
  const t = useTranslations('accountSettings');
  const tCommon = useTranslations('common');
  const accounts = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: async () => {
      const { data, error } = await authClient.listAccounts();
      if (error || !data) throw new Error('Accounts not loaded');
      return data;
    },
  });

  if (accounts.isError) {
    return (
      <ErrorState
        heading={t('accountsErrorHeading')}
        description={t('accountsErrorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void accounts.refetch()}
      />
    );
  }
  if (!accounts.data) {
    return (
      <div>
        <p role="status" className="sr-only">
          {t('accountsLoading')}
        </p>
        <Skeleton className="h-[116px] w-full" />
        <Skeleton className="mt-8 h-20 w-full" />
      </div>
    );
  }

  const hasPassword = accounts.data.some((account) => account.providerId === 'credential');
  const google = accounts.data.find((account) => account.providerId === 'google');

  return (
    <>
      <Block title={t('passwordHeading')}>
        {hasPassword ? <ChangePassword /> : <SetPassword email={me.email} />}
      </Block>
      <GoogleBlock accountId={google?.id} onlyMethod={accounts.data.length === 1} />
    </>
  );
}

type AccountSettingsProps = {
  /** Set when the page was reached from one of the two links of an email change. */
  emailLink?: 'confirmed' | 'failed';
  /** Set when Google refused to link. */
  linkError?: boolean;
};

/** S13 Settings, Account section (SPEC 59). */
export function AccountSettings({ emailLink, linkError }: AccountSettingsProps) {
  const t = useTranslations('accountSettings');
  return (
    <SettingsSection title={t('title')} intro={t('intro')}>
      {(me) => (
        <div className="flex flex-col gap-8">
          {emailLink === 'confirmed' ? (
            <AuthAlert tone="info">{t('emailLinkDone', { email: me.email })}</AuthAlert>
          ) : null}
          {emailLink === 'failed' ? (
            <AuthAlert tone="error">{t('emailLinkFailed')}</AuthAlert>
          ) : null}
          {linkError ? <AuthAlert tone="error">{t('linkError')}</AuthAlert> : null}
          <EmailBlock me={me} />
          <SignInMethods me={me} />
        </div>
      )}
    </SettingsSection>
  );
}
