// Plain constants, so the server route can read them too (a 'use client' file only exports
// client references).

export const LIBRARY_PAGE = 'mx-auto max-w-(--content-max) px-4 py-8';

/** 2 columns on phones, 4 on tablets, 6 on desktop (DESIGN "Responsive"). */
export const GRID_COLUMNS =
  'grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 min-[1200px]:grid-cols-6';

/** The columns of a list row on desktop: book, status, progress, rating, tags, date. */
export const ROW_COLUMNS =
  'min-[1200px]:grid min-[1200px]:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1.2fr)] min-[1200px]:items-center min-[1200px]:gap-4';
