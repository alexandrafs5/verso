'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useId } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { cn } from '@/lib/utils';
import {
  type CalendarRange,
  type CalendarWeek,
  calendarWeeks,
  monthStarts,
  type ShadeLevel,
  shadeLevel,
  weekStartOf,
} from './heatmap';
import { PANEL, PANEL_TITLE } from './stats-layout';
import { useCalendarDays } from './use-stats';

const SHADES: Record<ShadeLevel, string> = {
  0: 'bg-border',
  1: 'bg-brass/30',
  2: 'bg-brass/55',
  3: 'bg-brass/80',
  4: 'bg-brass',
};
const LEVELS: ShadeLevel[] = [0, 1, 2, 3, 4];
const CELL = 'block size-3.5 shrink-0 rounded-[2px]';
/** One week column: the cell and the gap after it. */
const COLUMN_PX = 17;
const LABELLED_ROWS = [1, 3, 5];

type ReadingCalendarProps = {
  range: CalendarRange;
  /** What the days shown are, beside the title. */
  note: string;
};

/** The days of the range as a heatmap of pages read (SPEC 39). No reading, no panel. */
export function ReadingCalendar({ range, note }: ReadingCalendarProps) {
  const t = useTranslations('stats');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const id = useId();
  const calendar = useCalendarDays(range);
  // The grid opens at the latest day when it is wider than the panel.
  const toLatest = useCallback((element: HTMLDivElement | null) => {
    if (element) element.scrollLeft = element.scrollWidth;
  }, []);

  if (calendar.isPending) return <Skeleton className="h-60 w-full" />;
  if (calendar.isError) {
    return (
      <ErrorState
        heading={t('errorTitle')}
        description={t('errorBody')}
        retryLabel={tCommon('retry')}
        onRetry={() => void calendar.refetch()}
      />
    );
  }

  const weeks = calendarWeeks(range, calendar.days, weekStartOf(locale));
  if (!weeks.some((week) => week.some((day) => day && day.pages !== null))) return null;

  return (
    <section aria-labelledby={id} className={PANEL}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className={PANEL_TITLE}>
          {t('calendar.title')}
        </h2>
        <p className="text-xs text-muted">{note}</p>
      </div>
      <div className="mt-4 flex gap-2">
        <WeekdayLabels weekStart={weekStartOf(locale)} locale={locale} />
        <div ref={toLatest} className="min-w-0 flex-1 overflow-x-auto p-1">
          <MonthLabels weeks={weeks} locale={locale} />
          <div role="grid" aria-labelledby={id} className="flex w-max flex-col gap-[3px]">
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <div key={row} role="row" className="flex gap-[3px]">
                {weeks.map((week, column) => {
                  const day = week[row];
                  return day ? (
                    <span
                      key={day.date}
                      role="gridcell"
                      className={cn(CELL, SHADES[shadeLevel(day.pages)])}
                    />
                  ) : (
                    <span key={column} aria-hidden="true" className={CELL} />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-xs text-muted">
        <span>{t('calendar.less')}</span>
        {LEVELS.map((level) => (
          <span key={level} aria-hidden="true" className={cn(CELL, SHADES[level])} />
        ))}
        <span>{t('calendar.more')}</span>
      </div>
    </section>
  );
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

function MonthLabels({ weeks, locale }: { weeks: CalendarWeek[]; locale: string }) {
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  return (
    <div aria-hidden="true" className="relative mb-1 h-4 text-xs text-muted">
      {monthStarts(weeks).map(({ week, date }) => (
        <span key={date} className="absolute top-0 leading-4" style={{ left: week * COLUMN_PX }}>
          {month.format(utc(date))}
        </span>
      ))}
    </div>
  );
}

/** Beside the scroll area, so the names stay in view. 2023-01-01 is a Sunday. */
function WeekdayLabels({ weekStart, locale }: { weekStart: 0 | 1; locale: string }) {
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  return (
    <div aria-hidden="true" className="flex flex-col gap-[3px] pt-6 text-[11px] text-muted">
      {[0, 1, 2, 3, 4, 5, 6].map((row) => (
        <span key={row} className="h-3.5 leading-3.5">
          {LABELLED_ROWS.includes(row)
            ? weekday.format(utc(`2023-01-0${1 + ((weekStart + row) % 7)}`))
            : null}
        </span>
      ))}
    </div>
  );
}
