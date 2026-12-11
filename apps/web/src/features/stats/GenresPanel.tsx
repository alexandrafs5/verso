'use client';

import { GENRES, type StatsResponse } from '@verso/shared';
import { useTranslations } from 'next-intl';
import { ChartPanel } from './ChartPanel';
import { RankChart } from './charts';

/** The top genres of the finished reads. A genre outside the fixed list keeps its stored name. */
export function GenresPanel({ genres }: { genres: StatsResponse['genres'] }) {
  const t = useTranslations('stats.charts');
  const tGenre = useTranslations('genres');
  const rows = genres.map(({ slug, name, books }) => {
    const known = GENRES.find((genre) => genre.slug === slug);
    const label = known ? tGenre(known.slug) : name;
    return { key: slug, label, name: label, value: books };
  });

  return (
    <ChartPanel title={t('genres')} columns={[t('genre'), t('books')]} rows={rows}>
      <RankChart rows={rows} />
    </ChartPanel>
  );
}
