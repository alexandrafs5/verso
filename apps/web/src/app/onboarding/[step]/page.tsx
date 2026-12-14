import { notFound } from 'next/navigation';
import { OnboardingFlow } from '@/features/onboarding/OnboardingFlow';
import { parseStep } from '@/features/onboarding/steps';
import { pageMetadata } from '@/lib/page-metadata';

export const generateMetadata = pageMetadata('onboarding');

export default async function OnboardingStepPage({
  params,
}: {
  params: Promise<{ step: string }>;
}) {
  const step = parseStep((await params).step);
  if (step === null) notFound();
  return <OnboardingFlow step={step} />;
}
