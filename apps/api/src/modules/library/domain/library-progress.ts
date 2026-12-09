import type { BookStatus, LibraryProgress } from '@verso/shared';

export type ProgressInput = {
  status: BookStatus;
  /** The IN_PROGRESS reading, if there is one. */
  reading: { percentBp: number; currentPage: number | null } | null;
  /** Of the saved edition. */
  pageCount: number | null;
  /** `UserBook.progressStyle`: null means "use the user's". */
  bookStyle: LibraryProgress['unit'] | null;
  userStyle: LibraryProgress['unit'];
};

/**
 * The progress a library book shows (SPEC 22): only while it is being read. Pages need both the
 * current page and the page count, else the unit is percent. Pure: no Nest or Prisma imports.
 */
export function libraryProgress(input: ProgressInput): LibraryProgress | null {
  const { status, reading, pageCount, bookStyle, userStyle } = input;
  if (status !== 'READING' || !reading) return null;
  const hasPages = reading.currentPage !== null && pageCount !== null && pageCount > 0;
  const style = bookStyle ?? userStyle;
  return {
    percentBp: reading.percentBp,
    unit: style === 'PAGES' && hasPages ? 'PAGES' : 'PERCENT',
    style,
    currentPage: reading.currentPage,
    pageCount,
  };
}
