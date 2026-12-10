// Plain constants, so the server route can read them too (a 'use client' file only exports
// client references).

// The shell already pads and centers the content (max 1200px).
export const LIBRARY_PAGE = 'w-full';

/** 2 columns on phones, 4 on tablets, 6 on desktop (DESIGN "Responsive"). */
export const GRID_COLUMNS =
  'grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 md:gap-x-7 md:gap-y-10 desktop:grid-cols-6';

/** The columns of a list row on desktop: book, status, progress, rating, tags, date. */
export const ROW_COLUMNS =
  'desktop:grid desktop:grid-cols-[minmax(0,2.4fr)_130px_120px_80px_minmax(0,1.4fr)_100px] desktop:items-center desktop:gap-5';
