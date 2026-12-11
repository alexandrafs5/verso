'use client';

import type { StatsResponse } from '@verso/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { AuthorsPanel } from './AuthorsPanel';
import { BooksDialog, type BooksSubject } from './BooksDialog';
import { monthRows } from './chart-rows';
import { ChartPanel } from './ChartPanel';
import { ColumnChart, PaceChart } from './charts';
import { GenresPanel } from './GenresPanel';
import { GoalPanel } from './GoalPanel';
import { Headline } from './Headline';
import { calendarRange, readingIn } from './heatmap';
import { DailyPagesPanel, MonthlyPagesPanel } from './PagesPanel';
import { ReadingCalendar } from './ReadingCalendar';
import { RecordsPanel } from './RecordsPanel';
import { PANEL_GRID } from './stats-layout';
import { type DateRange, isDaily, type StatsPeriod } from './stats-period';

type StatsBodyProps = {
  stats: StatsResponse;
  period: StatsPeriod;
  range: DateRange;
  today: string;
};

/** Everything under the period selector. A panel without data is left out. */
export function StatsBody({ stats, period, range, today }: StatsBodyProps) {
  const t = useTranslations('stats');
  const locale = useLocale();
  const { totals, goal, booksPerYear, genres, authors, records } = stats;
  // A year in progress comes with its twelve months.
  const months = stats.months.filter(({ month }) => month <= today.slice(0, 7));
  const [opened, setOpened] = useState<{ subject: BooksSubject; opener: HTMLElement } | null>(null);
  const open = (subject: BooksSubject, opener: HTMLElement) => setOpened({ subject, opener });
  const empty = totals.daysRead === 0 && totals.booksFinished === 0;

  // Without a session in the days shown there is nothing to ask the calendar for.
  const shown = calendarRange(period, today);
  const reading = shown ? readingIn(months, shown) : 'none';
  const calendar = reading === 'none' ? null : shown;

  const pace = monthRows(months, locale, (month) => month.avgPagesPerDay ?? 0);
  const years = booksPerYear.map(({ year, books }) => ({
    key: String(year),
    label: String(year),
    name: String(year),
    value: books,
  }));
  const hasRecords = Object.values(records).some((record) => record !== null);

  return (
    <>
      <Headline totals={totals} />
      {goal ? <GoalPanel goal={goal} currentYear={Number(today.slice(0, 4))} /> : null}
      {empty ? <p className="text-muted">{t('emptyPeriod')}</p> : null}

      <Pair>
        {totals.pagesRead === 0 ? null : isDaily(period) && range.from && range.to ? (
          <DailyPagesPanel from={range.from} to={range.to} />
        ) : (
          <MonthlyPagesPanel months={months} />
        )}
        {genres.length > 0 ? <GenresPanel genres={genres} onOpen={open} /> : null}
      </Pair>

      <Pair>
        {totals.pagesRead > 0 && months.length >= 2 ? (
          <ChartPanel
            title={t('charts.pace')}
            columns={[t('charts.month'), t('charts.pagesPerDay')]}
            rows={pace}
          >
            <PaceChart rows={pace} />
          </ChartPanel>
        ) : null}
        {years.length > 0 ? (
          <ChartPanel
            title={t('charts.booksPerYear')}
            columns={[t('charts.year'), t('charts.books')]}
            rows={years}
          >
            <ColumnChart rows={years} />
          </ChartPanel>
        ) : null}
      </Pair>

      {calendar ? (
        <ReadingCalendar
          key={calendar.from}
          range={calendar}
          skeleton={reading === 'sure'}
          note={period.kind === 'year' ? String(period.year) : t('calendar.last12')}
        />
      ) : null}

      <Pair>
        {authors.length > 0 ? <AuthorsPanel authors={authors} onOpen={open} /> : null}
        {hasRecords ? <RecordsPanel records={records} /> : null}
      </Pair>

      <p className="text-[13px] text-muted">
        {t('notes.abandoned')}
        {period.kind !== 'all' && totals.unknownDateBooks > 0
          ? ` ${t('notes.unknownDates', { count: totals.unknownDateBooks })}`
          : null}
      </p>

      {opened ? (
        <BooksDialog
          subject={opened.subject}
          opener={opened.opener}
          range={range}
          onClose={() => setOpened(null)}
        />
      ) : null}
    </>
  );
}

/** Two panels side by side on a wide screen; a lone panel takes the row, none takes no room. */
function Pair({ children }: { children: [React.ReactNode, React.ReactNode] }) {
  const panels = children.filter(Boolean);
  if (panels.length === 0) return null;
  return <div className={panels.length === 2 ? PANEL_GRID : 'grid gap-5'}>{panels}</div>;
}
