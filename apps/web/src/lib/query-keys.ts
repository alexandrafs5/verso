export const queryKeys = {
  health: ['health'] as const,
  me: ['me'] as const,
  usernameAvailability: (username: string) => ['username-availability', username] as const,
  searchBooks: (q: string, genre?: string) => ['search', 'books', q, genre ?? null] as const,
  work: (ref: string) => ['catalog', 'work', ref] as const,
  workEditions: (ref: string) => ['catalog', 'work', ref, 'editions'] as const,
  author: (ref: string) => ['catalog', 'author', ref] as const,
  series: (id: string) => ['catalog', 'series', id] as const,
  /** The user's tags with their book counts (Settings). */
  tags: ['tags'] as const,
  /** The archived books (Settings → Data). */
  archived: ['archived'] as const,
  /** Every library list starts with this. */
  libraryAll: ['library'] as const,
  library: (status: string | null, tags: string[], sort: string) =>
    ['library', status, tags.join(','), sort] as const,
};
