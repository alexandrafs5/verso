// Plain constants, so the server route can read them too.

// The shell already pads and centers the content (max 1200px).
export const BOOK_PAGE = 'w-full';

export const BOOK_LAYOUT = 'grid items-start gap-7 md:grid-cols-[260px_minmax(0,1fr)] md:gap-14';

/** The href of S8 for a book of the library (SPEC 28). */
export const bookHref = (userBookId: string): string => `/library/${userBookId}`;
