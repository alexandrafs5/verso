import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { Messages } from '@verso/i18n';
import { pageTitle } from './page-title';

/** `generateMetadata` of a route with a fixed title. */
export const pageMetadata = (key: keyof Messages['titles']) => async (): Promise<Metadata> => {
  const t = await getTranslations('titles');
  return { title: pageTitle(t(key)) };
};
