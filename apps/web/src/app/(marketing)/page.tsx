import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LandingPage } from '@/features/landing/LandingPage';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing');
  return { title: t('metaTitle'), description: t('subheadline') };
}

export default function Page() {
  return <LandingPage />;
}
