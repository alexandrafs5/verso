export const queryKeys = {
  /** Every admin query (SPEC 51). */
  adminAll: ['admin'] as const,
  adminManualBooks: (status: string) => ['admin', 'manual-books', status] as const,
  adminManualBook: (id: string) => ['admin', 'manual-book', id] as const,
  me: ['me'] as const,
  /** The sign-in methods of the account (Settings → Account). */
  accounts: ['me', 'accounts'] as const,
  usernameAvailability: (username: string) => ['username-availability', username] as const,
  searchBooks: (q: string, genre?: string) => ['search', 'books', q, genre ?? null] as const,
  searchUsers: (q: string) => ['search', 'users', q] as const,
  /** Without a locale it is the prefix of every language of the work, and of its editions. */
  work: (ref: string, locale?: string) =>
    locale ? (['catalog', 'work', ref, { locale }] as const) : (['catalog', 'work', ref] as const),
  /** Every public review list of every work page (SPEC 45). */
  workReviewsAll: ['work-reviews'] as const,
  workReviews: (ref: string) => ['work-reviews', ref] as const,
  workEditions: (ref: string) => ['catalog', 'work', ref, 'editions'] as const,
  author: (ref: string, locale?: string) =>
    locale
      ? (['catalog', 'author', ref, { locale }] as const)
      : (['catalog', 'author', ref] as const),
  series: (id: string) => ['catalog', 'series', id] as const,
  /** The user's tags with their book counts (Settings). */
  tags: ['tags'] as const,
  /** The archived books (Settings → Data). */
  archived: ['archived'] as const,
  /** The books hidden from the profile (Settings → Privacy). */
  hidden: ['hidden'] as const,
  /** Every book detail query (S8) starts with this. */
  bookAll: ['book'] as const,
  book: (id: string) => ['book', id, 'detail'] as const,
  bookReadings: (id: string) => ['book', id, 'readings'] as const,
  bookSessions: (id: string) => ['book', id, 'sessions'] as const,
  bookAnnotations: (id: string) => ['book', id, 'annotations'] as const,
  bookReview: (id: string) => ['book', id, 'review'] as const,
  /** The Home aggregate (S1). */
  home: ['home'] as const,
  stats: (from?: string, to?: string) => ['stats', from ?? null, to ?? null] as const,
  statsBooks: (kind: string, id: string, from?: string, to?: string) =>
    ['stats', 'books', kind, id, from ?? null, to ?? null] as const,
  statsCalendar: (year: number) => ['stats', 'calendar', year] as const,
  /** The yearly goal of one year (Settings). */
  goal: (year: number) => ['goal', year] as const,
  /** Every query of one profile starts with this (SPEC 42). */
  /** Every profile query of every user. */
  profileRoot: ['profile'] as const,
  profileAll: (username: string) => ['profile', username.toLowerCase()] as const,
  profile: (username: string) => ['profile', username.toLowerCase(), 'header'] as const,
  profileTab: (username: string, tab: string, status: string | null) =>
    ['profile', username.toLowerCase(), tab, status] as const,
  /** The owner's pending follow requests (SPEC 43). */
  followRequests: ['me', 'follow-requests'] as const,
  /** Every notification query starts with this (SPEC 48). */
  notificationsAll: ['notifications'] as const,
  notificationsList: (limit: number) => ['notifications', 'list', limit] as const,
  notificationsCount: ['notifications', 'count'] as const,
  /** The user's newest Goodreads import and its review list (SPEC 56). */
  importLatest: ['import', 'latest'] as const,
  importReview: (id: string) => ['import', id, 'review'] as const,
  /** Every library list starts with this. */
  libraryAll: ['library'] as const,
  library: (status: string | null, tags: string[], sort: string) =>
    ['library', status, tags.join(','), sort] as const,
};
