'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { type Me, USERNAME_UNAVAILABLE_REASONS } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TEXT_AREA } from '@/features/annotations/dialog-layout';
import { AuthAlert, AuthField, fieldA11y } from '@/features/auth/AuthFormParts';
import { useRestoreFocus } from '@/features/auth/use-restore-focus';
import { useUpdateMe } from '@/features/me/use-me';
import { AvatarPicker } from '@/features/onboarding/AvatarPicker';
import { BIO_MAX } from '@/features/onboarding/StepBio';
import { useAvatarEditor } from '@/features/onboarding/use-avatar-editor';
import { useUsernameAvailability } from '@/features/onboarding/use-username-availability';
import { ApiError } from '@/lib/api-client';
import { useSession } from '@/lib/auth-client';
import { queryKeys } from '@/lib/query-keys';
import { SettingsSection } from './SettingsSection';

const formSchema = z.object({
  name: z.string().trim().min(1, 'nameRequired').max(80, 'nameTooLong'),
  username: z.string().trim().min(1, 'usernameRequired'),
  bio: z.string().trim().max(BIO_MAX, 'bioTooLong'),
});
type FormValues = z.infer<typeof formSchema>;
type Reason = (typeof USERNAME_UNAVAILABLE_REASONS)[number];

const isReason = (value: string): value is Reason =>
  (USERNAME_UNAVAILABLE_REASONS as readonly string[]).includes(value);

/** The top bar and the profile pages show the name, username and photo too. */
function useRefreshIdentity() {
  const queryClient = useQueryClient();
  const { refetch } = useSession();
  return () => {
    void refetch();
    void queryClient.invalidateQueries({ queryKey: queryKeys.profileRoot });
  };
}

function PhotoBlock({ me }: { me: Me }) {
  const t = useTranslations('profileSettings');
  const tOnboarding = useTranslations('onboarding');
  const editor = useAvatarEditor(me);
  const refresh = useRefreshIdentity();

  // Saving, removing and cancelling take their button away: focus goes to the first one left.
  const block = useRef<HTMLDivElement>(null);
  const [refocus, setRefocus] = useState(false);
  useEffect(() => {
    if (!refocus || editor.busy) return;
    block.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
    setRefocus(false);
  }, [refocus, editor.busy]);

  async function run(action: () => Promise<boolean>, message: string) {
    if (!(await action())) return;
    setRefocus(true);
    toast.success(message);
    refresh();
  }

  return (
    <div ref={block} className="flex flex-col items-start gap-4">
      <h3 className="text-sm font-medium">{t('photoHeading')}</h3>
      <AvatarPicker
        editor={{
          ...editor,
          remove: async () => {
            await run(editor.remove, t('photoRemoved'));
            return true;
          },
        }}
      />
      {editor.image ? (
        <div className="flex gap-2.5">
          <Button
            type="button"
            disabled={editor.busy}
            onClick={() => void run(editor.save, t('photoSaved'))}
          >
            {tOnboarding('photo.save')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={editor.busy}
            onClick={() => {
              editor.cancel();
              setRefocus(true);
            }}
          >
            {t('cancelPhoto')}
          </Button>
        </div>
      ) : null}
      {editor.error ? (
        <AuthAlert tone="error">{tOnboarding(`photo.errors.${editor.error}`)}</AuthAlert>
      ) : null}
    </div>
  );
}

function DetailsForm({ me }: { me: Me }) {
  const t = useTranslations('profileSettings');
  const tStep = useTranslations('onboarding.name');
  const tBio = useTranslations('onboarding.bio');
  const tCommon = useTranslations('common');
  const updateMe = useUpdateMe();
  const refresh = useRefreshIdentity();
  const {
    register,
    handleSubmit,
    watch,
    setFocus,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: me.name, username: me.username ?? '', bio: me.bio ?? '' },
  });
  useRestoreFocus(updateMe.isPending);

  // A reason the server gave on save (taken, or rejected by the policy).
  const [serverReason, setServerReason] = useState<Reason | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const availability = useUsernameAvailability(watch('username'), me.username);
  const bioLength = watch('bio').length;

  const onSubmit = handleSubmit((values) => {
    setFailure(null);
    if (availability.kind === 'unavailable') {
      setFocus('username');
      return;
    }
    updateMe.mutate(
      { name: values.name, username: values.username, bio: values.bio || null },
      {
        onSuccess: (saved) => {
          reset({ name: saved.name, username: saved.username ?? '', bio: saved.bio ?? '' });
          toast.success(t('saved'));
          refresh();
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'USERNAME_TAKEN') {
            setServerReason('TAKEN');
          } else if (
            error instanceof ApiError &&
            error.code === 'USERNAME_INVALID' &&
            isReason(error.problem?.detail ?? '')
          ) {
            setServerReason(error.problem?.detail as Reason);
          } else {
            const limited = error instanceof ApiError && error.code === 'RATE_LIMITED';
            setFailure(limited ? tCommon('rateLimited') : t('saveError'));
            return;
          }
          setFocus('username');
        },
      },
    );
  });

  const usernameError = errors.username
    ? tStep('errors.usernameRequired')
    : serverReason
      ? tStep(`availability.${serverReason}`)
      : availability.kind === 'unavailable'
        ? tStep(`availability.${availability.reason}`)
        : null;
  const usernameStatus =
    usernameError ??
    (watch('username') === me.username
      ? null
      : availability.kind === 'checking'
        ? tStep('availability.checking')
        : availability.kind === 'available'
          ? tStep('availability.available')
          : availability.kind === 'error'
            ? tStep('availability.checkFailed')
            : null);
  const nameError = errors.name?.message as 'nameRequired' | 'nameTooLong' | undefined;

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <AuthField
        id="profile-name"
        label={tStep('nameLabel')}
        error={nameError ? tStep(`errors.${nameError}`) : undefined}
      >
        <Input
          {...fieldA11y('profile-name', Boolean(nameError))}
          autoComplete="name"
          disabled={updateMe.isPending}
          {...register('name')}
        />
      </AuthField>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="profile-username" className="text-[13px] font-medium">
          {tStep('usernameLabel')}
        </label>
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"
          >
            @
          </span>
          <Input
            id="profile-username"
            className="pl-7"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={updateMe.isPending}
            aria-invalid={usernameError ? true : undefined}
            aria-describedby="profile-username-hint profile-username-status"
            {...register('username', { onChange: () => setServerReason(null) })}
          />
        </div>
        <p id="profile-username-hint" className="m-0 text-sm text-muted">
          {tStep('usernameHint')} {t('usernameLinkHint')}
        </p>
        <p
          id="profile-username-status"
          aria-live="polite"
          className={`m-0 min-h-5 text-sm ${usernameError ? 'text-danger' : 'text-muted'}`}
        >
          {usernameStatus}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="profile-bio" className="text-[13px] font-medium">
          {tBio('label')}
        </label>
        <textarea
          id="profile-bio"
          rows={5}
          disabled={updateMe.isPending}
          aria-invalid={errors.bio ? true : undefined}
          aria-describedby="profile-bio-hint"
          className={TEXT_AREA}
          {...register('bio')}
        />
        <p
          id="profile-bio-hint"
          className={`m-0 flex justify-between gap-3 text-sm ${errors.bio ? 'text-danger' : 'text-muted'}`}
        >
          <span>{errors.bio ? tBio('invalid') : tBio('hint')}</span>
          <span className="tabular-nums">{tBio('count', { count: bioLength, max: BIO_MAX })}</span>
        </p>
      </div>

      {failure ? <AuthAlert tone="error">{failure}</AuthAlert> : null}
      <Button type="submit" className="self-start" disabled={updateMe.isPending}>
        {t('save')}
      </Button>
    </form>
  );
}

/** S13 Settings, Profile section (SPEC 59). */
export function ProfileSettings() {
  const t = useTranslations('profileSettings');
  return (
    <SettingsSection title={t('title')} intro={t('intro')}>
      {(me) => (
        <div className="flex flex-col gap-8">
          <PhotoBlock me={me} />
          <DetailsForm me={me} />
        </div>
      )}
    </SettingsSection>
  );
}
