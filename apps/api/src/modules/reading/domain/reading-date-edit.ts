import type { LocalDate, ReadingState } from './reading-lifecycle.js';

export type ReadingDateErrorCode =
  'READING_DATE_IN_FUTURE' | 'FINISHED_DATE_NOT_ALLOWED' | 'READING_DATES_ORDER';

export class ReadingDateError extends Error {
  readonly code: ReadingDateErrorCode;

  constructor(code: ReadingDateErrorCode) {
    super(code);
    this.name = 'ReadingDateError';
    this.code = code;
  }
}

export type DateEdit = {
  reading: { state: ReadingState; startedOn: LocalDate | null; finishedOn: LocalDate | null };
  /** `undefined` leaves the date as it is, `null` clears it. */
  patch: { startedOn?: LocalDate | null; finishedOn?: LocalDate | null };
  /** The date in the user's time zone. */
  today: LocalDate;
};

/**
 * The rules for editing the dates of a reading (SPEC 28): never after today, a finish date only on
 * a FINISHED reading, and never a finish before the start. Returns the dates to store. The check
 * of the order uses the stored date of the one not sent. Pure: no Nest or Prisma imports.
 */
export class ReadingDateEdit {
  static apply(edit: DateEdit): { startedOn: LocalDate | null; finishedOn: LocalDate | null } {
    const { reading, patch, today } = edit;
    const startedOn = patch.startedOn === undefined ? reading.startedOn : patch.startedOn;
    const finishedOn = patch.finishedOn === undefined ? reading.finishedOn : patch.finishedOn;

    // YYYY-MM-DD strings sort like dates.
    for (const date of [patch.startedOn, patch.finishedOn]) {
      if (date && date > today) throw new ReadingDateError('READING_DATE_IN_FUTURE');
    }
    if (patch.finishedOn && reading.state !== 'FINISHED') {
      throw new ReadingDateError('FINISHED_DATE_NOT_ALLOWED');
    }
    if (startedOn && finishedOn && finishedOn < startedOn) {
      throw new ReadingDateError('READING_DATES_ORDER');
    }
    return { startedOn, finishedOn };
  }
}
