// Plain constants, so the server route can read them too.

export const BOOK_PAGE = 'mx-auto max-w-(--content-max) px-4 py-8';

export const BOOK_LAYOUT = 'grid gap-8 md:grid-cols-[16rem_minmax(0,1fr)]';

/** The href of S8 for a book of the library (SPEC 28). */
export const bookHref = (userBookId: string): string => `/library/${userBookId}`;
