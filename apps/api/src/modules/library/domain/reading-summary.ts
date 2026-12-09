export type FinishedReading = {
  state: 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';
  /** A `date` column: midnight UTC. */
  finishedOn: Date | null;
};

/**
 * What the library shows about the readings of a book (SPEC 22): how many are finished, and the
 * latest finish date that is known. Pure: no Nest or Prisma imports.
 */
export function readingSummary(readings: readonly FinishedReading[]): {
  readCount: number;
  finishedOn: string | null;
} {
  const finished = readings.filter((reading) => reading.state === 'FINISHED');
  // YYYY-MM-DD strings sort like dates.
  const dates = finished
    .flatMap((reading) =>
      reading.finishedOn ? [reading.finishedOn.toISOString().slice(0, 10)] : [],
    )
    .sort();
  return { readCount: finished.length, finishedOn: dates.at(-1) ?? null };
}
