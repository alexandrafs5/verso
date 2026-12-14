'use client';

import type { Me } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent } from 'react';
import { AvatarPicker } from './AvatarPicker';
import { OnboardingShell, STEP_FORM_ID } from './OnboardingShell';
import { useAvatarEditor } from './use-avatar-editor';

type StepPhotoProps = { me: Me; onBack: () => void; onNext: () => void };

// Step 2 (optional).
export function StepPhoto({ me, onBack, onNext }: StepPhotoProps) {
  const t = useTranslations('onboarding');
  const editor = useAvatarEditor(me);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!editor.image || (await editor.save())) onNext();
  }

  return (
    <OnboardingShell
      step={2}
      pending={editor.busy}
      error={editor.error ? t(`photo.errors.${editor.error}`) : null}
      // Nothing to save without a photo: the only action is Skip.
      showPrimary={Boolean(editor.image) || Boolean(me.image)}
      primaryLabel={editor.image ? t('photo.save') : undefined}
      onBack={onBack}
      onSkip={onNext}
    >
      <form id={STEP_FORM_ID} onSubmit={(event) => void onSubmit(event)}>
        <AvatarPicker editor={editor} />
      </form>
    </OnboardingShell>
  );
}
