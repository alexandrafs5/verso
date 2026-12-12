'use client';

import { type Me, updateMeSchema } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { TEXT_AREA } from '@/features/annotations/dialog-layout';
import { useRestoreFocus } from '@/features/auth/use-restore-focus';
import { useUpdateMe } from '@/features/me/use-me';
import { OnboardingShell, STEP_FORM_ID } from './OnboardingShell';

const FIELD_ID = 'onboarding-bio';
export const BIO_MAX = 300;

type StepBioProps = { me: Me; onBack: () => void; onNext: () => void };

// Step 3 (optional): a short bio. Left blank, Continue just moves on without saving.
export function StepBio({ me, onBack, onNext }: StepBioProps) {
  const t = useTranslations('onboarding');
  const updateMe = useUpdateMe();
  const [value, setValue] = useState(me.bio ?? '');
  const [invalid, setInvalid] = useState(false);

  // The field is disabled while saving; this puts focus back where it was afterwards.
  useRestoreFocus(updateMe.isPending);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed === '' && !me.bio) {
      onNext();
      return;
    }
    const parsed = updateMeSchema.safeParse({ bio: trimmed === '' ? null : trimmed });
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    updateMe.mutate(parsed.data, { onSuccess: onNext });
  }

  return (
    <OnboardingShell
      step={3}
      pending={updateMe.isPending}
      error={updateMe.isError ? t('saveFailed') : null}
      onBack={onBack}
      onSkip={onNext}
    >
      <form id={STEP_FORM_ID} noValidate onSubmit={onSubmit} className="flex flex-col gap-1.5">
        <label htmlFor={FIELD_ID} className="text-sm font-medium">
          {t('bio.label')}
        </label>
        <textarea
          id={FIELD_ID}
          rows={5}
          value={value}
          disabled={updateMe.isPending}
          aria-invalid={invalid || undefined}
          aria-describedby={`${FIELD_ID}-hint`}
          onChange={(event) => {
            setValue(event.target.value);
            setInvalid(false);
          }}
          className={TEXT_AREA}
        />
        <p
          id={`${FIELD_ID}-hint`}
          className={`m-0 flex justify-between gap-3 text-sm ${invalid ? 'text-danger' : 'text-muted'}`}
        >
          <span>{invalid ? t('bio.invalid') : t('bio.hint')}</span>
          <span className="tabular-nums">
            {t('bio.count', { count: value.length, max: BIO_MAX })}
          </span>
        </p>
      </form>
    </OnboardingShell>
  );
}
