'use client';

import { useLocale } from 'next-intl';
import { type ReactNode, useId } from 'react';
import { cn } from '@/lib/utils';
import { PANEL, PANEL_TITLE } from './stats-layout';

export type ChartRow = {
  key: string;
  /** Short, for the axis. */
  label: string;
  /** Full, for the tooltip and the table. */
  name: string;
  value: number;
};

type ChartPanelProps = {
  title: string;
  /** Headers of the hidden table: what a row is and what its value counts. */
  columns: [string, string];
  rows: ChartRow[];
  children: ReactNode;
  className?: string;
};

/** A chart with its values as a table for screen readers; the drawing is hidden from them. */
export function ChartPanel({ title, columns, rows, children, className }: ChartPanelProps) {
  const id = useId();
  const number = new Intl.NumberFormat(useLocale());
  return (
    <section aria-labelledby={id} className={cn(PANEL, className)}>
      <h2 id={id} className={PANEL_TITLE}>
        {title}
      </h2>
      <div aria-hidden="true" className="mt-5 min-w-0">
        {children}
      </div>
      {/* The wrapper is clipped, because a table ignores the width of `sr-only`. */}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{columns[0]}</th>
              <th scope="col">{columns[1]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.name}</th>
                <td>{number.format(row.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
