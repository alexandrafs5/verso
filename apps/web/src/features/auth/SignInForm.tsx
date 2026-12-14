'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { signInSchema, type SignInInput } from '@verso/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { signIn } from '@/lib/auth-client';
import { AuthAlert, AuthField, OrDivider, fieldA11y, linkClass } from './AuthFormParts';
import { VERIFY_EMAIL_CALLBACK } from './auth-routes';
import { GoogleButton } from './GoogleButton';
import { mapAuthError, type AuthErrorKind } from './map-auth-error';
import { safeNextPath } from './safe-next';
import { PasswordField } from './PasswordField';
import { setPendingEmail } from './pending-email';
import { SIGNED_IN_HOME, useRedirectIfSignedIn } from './use-redirect-if-signed-in';
import { useRestoreFocus } from './use-restore-focus';
import { useWakeUpPing } from '@/lib/use-wake-up-ping';
import { validationKey } from './validation-messages';
import { withWaking } from './with-waking';

type Failure = Exclude<AuthErrorKind, 'unverified'> | 'google';

export function SignInForm({
  oauthFailed = false,
  resetSuccess = false,
  next = null,
}: {
  oauthFailed?: boolean;
  resetSuccess?: boolean;
  /** Where to go after signing in (SPEC 46). Only an in-app path is used. */
  next?: string | null;
}) {
  const t = useTranslations('auth');
  const router = useRouter();
  const destination = safeNextPath(next) ?? SIGNED_IN_HOME;
  useWakeUpPing();
  useRedirectIfSignedIn(destination);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof signInSchema>, unknown, SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  useRestoreFocus(isSubmitting);

  const [failure, setFailure] = useState<Failure | null>(oauthFailed ? 'google' : null);

  function applyError(error: unknown, email: string) {
    const kind = mapAuthError(error);
    if (kind === 'unverified') {
      // The API re-sends the verification email on this response (SPEC 08).
      setPendingEmail(email);
      router.replace('/verify-email');
    } else {
      setFailure(kind);
    }
  }

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFailure(null);
    try {
      // The callback only matters for the 403 case: the re-sent verification link lands here.
      const { error } = await withWaking(() =>
        signIn.email({ email, password, callbackURL: VERIFY_EMAIL_CALLBACK }),
      );
      if (error) {
        applyError(error, email);
        return;
      }
      router.replace(destination);
    } catch (error) {
      applyError(error, email);
    }
  });

  const emailKey = validationKey('email', errors.email?.type, getValues('email'));
  const passwordKey = validationKey('password', errors.password?.type, getValues('password'));

  return (
    <>
      <h1>{t('signIn.title')}</h1>
      <p className="mt-2 mb-8 text-muted">{t('signIn.subtitle')}</p>

      {resetSuccess ? <AuthAlert tone="info">{t('signIn.resetSuccess')}</AuthAlert> : null}
      {failure ? <AuthAlert tone="error">{t(`errors.${failure}`)}</AuthAlert> : null}

      <div className="flex flex-col gap-5">
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
          <AuthField
            id="sign-in-email"
            label={t('fields.email')}
            error={emailKey && t(`validation.${emailKey}`)}
          >
            <Input
              {...fieldA11y('sign-in-email', Boolean(emailKey))}
              type="email"
              autoComplete="email"
              disabled={isSubmitting}
              {...register('email')}
            />
          </AuthField>

          <AuthField
            id="sign-in-password"
            label={t('fields.password')}
            error={passwordKey && t(`validation.${passwordKey}`)}
            labelAction={
              <Link
                href="/forgot-password"
                className={`-my-3 inline-block py-3 text-sm ${linkClass}`}
              >
                {t('signIn.forgot')}
              </Link>
            }
          >
            <PasswordField
              {...fieldA11y('sign-in-password', Boolean(passwordKey))}
              autoComplete="current-password"
              disabled={isSubmitting}
              {...register('password')}
            />
          </AuthField>

          <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="mt-1">
            {isSubmitting ? t('signIn.submitting') : t('signIn.submit')}
          </Button>
        </form>

        <OrDivider label={t('orDivider')} />

        <GoogleButton
          disabled={isSubmitting}
          callbackURL={destination}
          onStart={() => setFailure(null)}
          onError={() => setFailure('google')}
        />
      </div>

      <p className="mt-7 text-sm text-muted">
        {t('signIn.noAccount')}{' '}
        <Link href="/sign-up" className={linkClass}>
          {t('signIn.createLink')}
        </Link>
      </p>
    </>
  );
}
