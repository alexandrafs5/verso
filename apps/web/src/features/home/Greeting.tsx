'use client';

import type { HomeResponse } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { firstName } from './home-format';

/** The changing greeting and its optional second line (SPEC 29, DESIGN S1). */
export function Greeting({
  home,
}: {
  home: Pick<HomeResponse, 'displayName' | 'timeOfDay' | 'line'>;
}) {
  const t = useTranslations('home');
  const { line } = home;

  const lineText = !line
    ? null
    : line.kind === 'STREAK'
      ? t('line.streak', { days: line.days })
      : line.kind === 'PAGES_LEFT'
        ? t('line.pagesLeft', { pages: line.pages, title: line.title })
        : t('line.notLoggedToday');

  return (
    <header>
      <h1 className="text-[34px] leading-[1.1] font-medium tracking-[-0.01em] break-words md:text-5xl md:leading-[1.1]">
        {t(`greeting.${home.timeOfDay}`, { name: firstName(home.displayName) })}
      </h1>
      {lineText ? <p className="mt-2.5 text-base break-words text-muted">{lineText}</p> : null}
    </header>
  );
}
