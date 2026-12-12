'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { ErrorState } from '@/components/verso/ErrorState';
import { useCompleteOnboarding, useMe } from '@/features/me/use-me';
import { ApiError } from '@/lib/api-client';
import { OnboardingLoading } from './OnboardingLoading';
import { StepBio } from './StepBio';
import { StepGoal } from './StepGoal';
import { StepImport } from './StepImport';
import { StepName } from './StepName';
import { StepPhoto } from './StepPhoto';
import { StepPrivacy } from './StepPrivacy';
import { StepProgressStyle } from './StepProgressStyle';
import { StepRatingStyle } from './StepRatingStyle';
import { TOTAL_STEPS, stepPath } from './steps';

type OnboardingFlowProps = { step: number };

export function OnboardingFlow({ step }: OnboardingFlowProps) {
  const t = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const { data: me, error, refetch } = useMe();
  const complete = useCompleteOnboarding();
  /** Where finishing leads. A ref: the redirect below runs as soon as onboarding is saved. */
  const exit = useRef('/home');

  const signedOut = error instanceof ApiError && error.status === 401;
  const alreadyDone = Boolean(me?.onboardingCompletedAt);
  // The username is the only required step: without it nothing past step 1 is reachable.
  const needsUsername = Boolean(me) && !me?.username && step !== 1;

  useEffect(() => {
    if (signedOut) router.replace('/sign-in');
    else if (alreadyDone) router.replace(exit.current);
    else if (needsUsername) router.replace(stepPath(1));
  }, [signedOut, alreadyDone, needsUsername, router]);

  if (error && !signedOut) {
    return (
      <div className="flex min-h-dvh flex-col justify-center bg-background py-12 text-foreground">
        <ErrorState
          heading={t('loadFailedTitle')}
          description={t('loadFailedBody')}
          retryLabel={tCommon('retry')}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  if (!me || signedOut || alreadyDone || needsUsername) return <OnboardingLoading />;

  const goTo = (n: number) => router.push(stepPath(n));
  const next = () => goTo(Math.min(step + 1, TOTAL_STEPS));
  const back = () => goTo(Math.max(step - 1, 1));
  const finish = (to: string) => {
    exit.current = to;
    complete.mutate(undefined, { onSuccess: () => router.replace(to) });
  };

  switch (step) {
    case 1:
      return <StepName me={me} onNext={next} />;
    case 2:
      return <StepPhoto me={me} onBack={back} onNext={next} />;
    case 3:
      return <StepBio me={me} onBack={back} onNext={next} />;
    case 4:
      return <StepRatingStyle me={me} onBack={back} onNext={next} />;
    case 5:
      return <StepProgressStyle me={me} onBack={back} onNext={next} />;
    case 6:
      return <StepPrivacy me={me} onBack={back} onNext={next} />;
    case 7:
      return <StepGoal me={me} onBack={back} onNext={next} />;
    default:
      // Step 8 is the last one: both of its actions finish onboarding.
      return (
        <StepImport
          pending={complete.isPending}
          failed={complete.isError}
          onBack={back}
          onSkip={() => finish('/home')}
          onImport={() => finish('/import')}
          onRetry={() => finish(exit.current)}
        />
      );
  }
}
