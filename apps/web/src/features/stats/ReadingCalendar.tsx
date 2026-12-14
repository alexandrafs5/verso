'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type KeyboardEvent, useCallback, useId, useState } from 'react';
import { focusRing } from '@/components/shell/nav';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/verso';
import { cn } from '@/lib/utils';
import {
  addDays,
  type CalendarDay,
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
  1: 'bg-brass/55',
  2: 'bg-brass/70',
  3: 'bg-brass/85',
  4: 'bg-brass',
};
const LEVELS: ShadeLevel[] = [0, 1, 2, 3, 4];
const CELL = 'block size-3.5 shrink-0 rounded-(--radius-heatmap-cell)';
/** One week column: the cell and the gap after it. */
const COLUMN_PX = 17;
const LABELLED_ROWS = [1, 3, 5];
/** Up and Down move a day, Left and Right a week. */
const STEPS: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -7,
  ArrowRight: 7,
};

type ReadingCalendarProps = {
  range: CalendarRange;
  /** What the days shown are, beside the title. */
  note: string;
  /** False when the panel may turn out to be left out, so nothing holds its place. */
  skeleton: boolean;
};

/** The days of the range as a heatmap of pages read (SPEC 39). No reading, no panel. */
export function ReadingCalendar({ range, note, skeleton }: ReadingCalendarProps) {
  const t = useTranslations('stats');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const id = useId();
  const calendar = useCalendarDays(range);
  const [selected, setSelected] = useState<string | null>(null);
  // The grid opens at the latest day when it is wider than the panel.
  const toLatest = useCallback((element: HTMLDivElement | null) => {
    if (element) element.scrollLeft = element.scrollWidth;
  }, []);

  if (calendar.isPending) return skeleton ? <CalendarSkeleton /> : null;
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

  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const describe = ({ date: day, pages }: CalendarDay) => {
    const values = { date: date.format(utc(day)) };
    if (pages === null) return t('calendar.none', values);
    return pages === 0 ? t('calendar.unknown', values) : t('calendar.pages', { ...values, pages });
  };
  const selectedDay = weeks.flat().find((day) => day && day.date === selected);
  // The grid is one tab stop: the selected day, else the latest.
  const tabStop = selectedDay?.date ?? range.to;

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const from = (event.target as HTMLElement).dataset.date;
    // Alt+Left is the browser's Back; leave shortcuts alone.
    if (!from || event.altKey || event.ctrlKey || event.metaKey) return;
    const step = STEPS[event.key];
    let next: string;
    if (step !== undefined) next = addDays(from, step);
    else if (event.key === 'Home') next = range.from;
    else if (event.key === 'End') next = range.to;
    else return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
  }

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
          <div
            role="grid"
            aria-labelledby={id}
            onKeyDown={move}
            className="flex w-max flex-col gap-[3px]"
          >
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <div key={row} role="row" className="flex gap-[3px]">
                {weeks.map((week, column) => {
                  const day = week[row];
                  return day ? (
                    <button
                      key={day.date}
                      type="button"
                      role="gridcell"
                      data-date={day.date}
                      tabIndex={day.date === tabStop ? 0 : -1}
                      aria-label={describe(day)}
                      aria-selected={day.date === selected}
                      title={describe(day)}
                      onFocus={() => setSelected(day.date)}
                      // Safari does not focus a button on a tap.
                      onClick={() => setSelected(day.date)}
                      className={cn(
                        CELL,
                        SHADES[shadeLevel(day.pages)],
                        focusRing,
                        day.date === selected &&
                          'outline-2 outline-offset-2 outline-ring outline-solid',
                      )}
                    />
                  ) : (
                    // An empty cell, so a screen reader counts the columns right.
                    <span key={column} role="gridcell" className={CELL} />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
        {/* The focused cell already says this to a screen reader. */}
        <p aria-hidden="true" data-testid="calendar-day" className="tabular-nums">
          {selectedDay ? describe(selectedDay) : t('calendar.hint')}
        </p>
        <div className="flex items-center gap-1.5">
          <span>{t('calendar.less')}</span>
          {LEVELS.map((level) => (
            <span key={level} aria-hidden="true" className={cn(CELL, SHADES[level])} />
          ))}
          <span>{t('calendar.more')}</span>
        </div>
      </div>
    </section>
  );
}

/** The panel's rows, so nothing moves when the days arrive. */
function CalendarSkeleton() {
  return (
    <div data-testid="calendar-skeleton" aria-hidden="true" className={PANEL}>
      <Skeleton className="h-5.5 w-40" />
      <Skeleton className="mt-4 h-36 w-full" />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-4.5 w-56" />
        <Skeleton className="h-4.5 w-48" />
      </div>
    </div>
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
