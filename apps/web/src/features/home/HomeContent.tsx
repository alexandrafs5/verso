'use client';

import { useTranslations } from 'next-intl';
import { ErrorState } from '@/components/verso';
import { LogProgressHost } from '@/features/progress/LogProgressHost';
import { Greeting } from './Greeting';
import { GoalCard } from './GoalCard';
import { HomeEmpty } from './HomeEmpty';
import { HomeSkeleton } from './HomeSkeleton';
import { MonthCard } from './MonthCard';
import { RecentHighlights } from './RecentHighlights';
import { ReadingCarousel } from './ReadingCarousel';
import { StreakCard } from './StreakCard';
import { useHome } from './use-home';
import { WantToReadRow } from './WantToReadRow';

/** S1 Home (SPEC 29): one request, then the sections of DESIGN S1 in order. */
export function HomeContent() {
  const t = useTranslations('home');
  const tCommon = useTranslations('common');
  const home = useHome();

  if (home.isPending) return <HomeSkeleton />;
  if (home.isError) {
    return (
      <ErrorState
        heading={t('loadErrorTitle')}
        description={t('loadErrorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void home.refetch()}
      />
    );
  }

  const data = home.data;
  if (data.libraryTotal === 0) {
    return (
      <>
        <Greeting home={data} />
        <HomeEmpty />
      </>
    );
  }

  return (
    <LogProgressHost>
      <div className="flex flex-col gap-10 md:gap-14">
        <Greeting home={data} />
        <ReadingCarousel books={data.reading} />
        <div className="grid gap-5 md:grid-cols-3">
          <StreakCard streak={data.streak} />
          <GoalCard goal={data.goal} />
          <MonthCard month={data.month} />
        </div>
        <RecentHighlights highlights={data.highlights} />
        <WantToReadRow want={data.wantToRead} />
      </div>
    </LogProgressHost>
  );
}
