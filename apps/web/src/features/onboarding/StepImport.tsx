'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useRestoreFocus } from '@/features/auth/use-restore-focus';
import { OnboardingShell, STEP_FORM_ID } from './OnboardingShell';

type StepImportProps = {
  pending: boolean;
  failed: boolean;
  onBack: () => void;
  /** Finishes onboarding and goes Home. */
  onSkip: () => void;
  /** Finishes onboarding and opens the import. */
  onImport: () => void;
  /** Repeats the choice that failed. */
  onRetry: () => void;
};

// Step 8 (optional): the last step offers the Goodreads import (S15) or Skip. Both finish
// onboarding. If finishing fails, the message comes with an explicit retry.
export function StepImport({
  pending,
  failed,
  onBack,
  onSkip,
  onImport,
  onRetry,
}: StepImportProps) {
  const t = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  // The buttons are disabled while finishing; this puts focus back where it was afterwards.
  useRestoreFocus(pending);
  return (
    <OnboardingShell
      step={8}
      primaryLabel={t('import.action')}
      pending={pending}
      error={failed ? t('saveFailed') : null}
      onBack={onBack}
      onSkip={onSkip}
    >
      <form
        id={STEP_FORM_ID}
        onSubmit={(event) => {
          event.preventDefault();
          onImport();
        }}
        className="flex flex-col gap-3"
      >
        <p className="m-0">{t('import.body')}</p>
        {failed ? (
          <div>
            <Button type="button" variant="secondary" disabled={pending} onClick={onRetry}>
              {tCommon('retry')}
            </Button>
          </div>
        ) : null}
      </form>
    </OnboardingShell>
  );
}
