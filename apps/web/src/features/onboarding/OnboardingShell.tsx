'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef } from 'react';
import { WakingBanner } from '@/components/shell/WakingBanner';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/verso';
import { AuthAlert } from '@/features/auth/AuthFormParts';
import { STEP_KEYS, TOTAL_STEPS, isOptionalStep } from './steps';

export const STEP_FORM_ID = 'onboarding-step-form';

type OnboardingShellProps = {
  step: number;
  /** Disables the controls while a request is in flight. */
  pending?: boolean;
  /** Inline problem message with the primary button as the retry. */
  error?: string | null;
  /** Hide the primary button on steps whose only action is Skip. */
  showPrimary?: boolean;
  /** Replaces "Continue" on the primary button. */
  primaryLabel?: string;
  /** Not used on step 1: there is nowhere to go back to. */
  onBack?: () => void;
  /** Only called on the optional steps (2, 3, 7 and 8). */
  onSkip?: () => void;
  children?: ReactNode;
};

// One step per screen (DESIGN P3): thin progress bar, "Step N of 8", Back, Skip on optional steps.
export function OnboardingShell({
  step,
  pending = false,
  error = null,
  showPrimary = true,
  primaryLabel,
  onBack,
  onSkip,
  children,
}: OnboardingShellProps) {
  const t = useTranslations('onboarding');
  const tShell = useTranslations('shell');
  const stepKey = STEP_KEYS[step - 1] as (typeof STEP_KEYS)[number];
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Focus follows the step: screen reader and keyboard users land on the new heading.
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <WakingBanner />
      <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between px-5 py-5 md:px-10">
        <span className="font-serif text-[28px] leading-none font-medium italic">
          {tShell('wordmark')}
        </span>
        <span className="text-[13px] text-muted tabular-nums">
          {t('stepOf', { current: step, total: TOTAL_STEPS })}
        </span>
      </header>
      <ProgressBar valueBp={(step / TOTAL_STEPS) * 10000} label={t('progressLabel')} />

      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-5 pt-9 pb-12 md:px-10 md:pt-18">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-[34px] leading-[1.1] text-balance outline-none md:text-[44px]"
        >
          {t(`steps.${stepKey}.title`)}
        </h1>
        <p className="mt-2.5 mb-9 text-base leading-[26px] text-muted">
          {t(`steps.${stepKey}.description`)}
        </p>

        <div className="flex-1">{children}</div>

        {error ? (
          <div className="mt-6">
            <AuthAlert tone="error">{error}</AuthAlert>
          </div>
        ) : null}

        <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
          <div>
            {step > 1 ? (
              <Button
                type="button"
                variant="secondary"
                className="bg-transparent"
                disabled={pending}
                onClick={onBack}
              >
                {t('back')}
              </Button>
            ) : null}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {isOptionalStep(step) ? (
              <Button
                type="button"
                variant="ghost"
                className="text-muted hover:bg-transparent hover:text-foreground"
                disabled={pending}
                onClick={onSkip}
              >
                {t('skip')}
              </Button>
            ) : null}
            {showPrimary ? (
              <Button
                type="submit"
                form={STEP_FORM_ID}
                className="px-[22px]"
                disabled={pending}
                aria-busy={pending}
              >
                {pending ? t('saving') : (primaryLabel ?? t('continue'))}
              </Button>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
