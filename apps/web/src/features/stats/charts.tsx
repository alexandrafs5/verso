'use client';

import { useLocale } from 'next-intl';
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ChartRow } from './ChartPanel';

const HEIGHT = 220;
const TICK = { fill: 'var(--text-secondary)', fontSize: 11 };
const AXIS_LINE = { stroke: 'var(--border)' };

// Recharts keyboard support is off: the drawing is hidden and the values are in a table.
const CHART = { accessibilityLayer: false, margin: { top: 4, right: 4, bottom: 0, left: 0 } };

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: ChartRow }[];
}) {
  const number = new Intl.NumberFormat(useLocale());
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <p className="rounded-(--radius-card) border border-border bg-raised px-2.5 py-1.5 text-xs text-foreground shadow-popover">
      {row.name}: <span className="font-medium tabular-nums">{number.format(row.value)}</span>
    </p>
  );
}

function useAxisNumber() {
  const format = new Intl.NumberFormat(useLocale(), { notation: 'compact' });
  return (value: number) => format.format(value);
}

/** Vertical bars: pages per day or month, and books per year. */
export function ColumnChart({ rows }: { rows: ChartRow[] }) {
  const format = useAxisNumber();
  return (
    <ResponsiveContainer width="100%" height={HEIGHT}>
      <BarChart data={rows} {...CHART}>
        <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={AXIS_LINE} />
        <YAxis
          width={36}
          tick={TICK}
          tickLine={false}
          axisLine={false}
          tickCount={4}
          allowDecimals={false}
          tickFormatter={format}
        />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--border)', opacity: 0.4 }} />
        <Bar
          dataKey="value"
          fill="var(--accent)"
          radius={[2, 2, 0, 0]}
          maxBarSize={36}
          isAnimationActive="auto"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** The reading pace over time. */
export function PaceChart({ rows }: { rows: ChartRow[] }) {
  const format = useAxisNumber();
  return (
    <ResponsiveContainer width="100%" height={HEIGHT}>
      <LineChart data={rows} {...CHART}>
        <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={AXIS_LINE} />
        <YAxis
          width={36}
          tick={TICK}
          tickLine={false}
          axisLine={false}
          tickCount={4}
          allowDecimals={false}
          tickFormatter={format}
        />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--border)' }} />
        <Line
          dataKey="value"
          stroke="var(--tobacco)"
          strokeWidth={1.5}
          dot={{ r: 2, fill: 'var(--tobacco)' }}
          isAnimationActive="auto"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Horizontal bars with their names and values: the genres. */
export function RankChart({ rows }: { rows: ChartRow[] }) {
  return (
    <ResponsiveContainer width="100%" height={rows.length * 34 + 8}>
      <BarChart data={rows} layout="vertical" {...CHART} margin={{ ...CHART.margin, right: 28 }}>
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="label"
          width={112}
          tick={TICK}
          tickLine={false}
          axisLine={false}
          interval={0}
        />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--border)', opacity: 0.4 }} />
        <Bar
          dataKey="value"
          fill="var(--tobacco)"
          radius={[0, 2, 2, 0]}
          barSize={8}
          isAnimationActive="auto"
          label={{ position: 'right', fill: 'var(--text-primary)', fontSize: 12 }}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
