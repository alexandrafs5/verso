import {
  type BookStatus,
  bookStatusSchema,
  LIBRARY_TAG_FILTER_MAX,
  type LibrarySort,
  librarySortSchema,
  UUID_RE,
} from '@verso/shared';

export const LIBRARY_ROUTE = '/library';

/** What the URL of the library screen holds (SPEC 22). `status` null is the "All" tab. */
export type LibraryParams = {
  status: BookStatus | null;
  /** Sorted, so the same selection always gives the same URL and cache key. */
  tags: string[];
  sort: LibrarySort;
};

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.filter((tag) => UUID_RE.test(tag)))]
    .sort()
    .slice(0, LIBRARY_TAG_FILTER_MAX);
}

/** An invalid value counts as the default. */
export function parseLibraryParams(search: URLSearchParams): LibraryParams {
  const status = bookStatusSchema.safeParse(search.get('status'));
  const sort = librarySortSchema.safeParse(search.get('sort'));
  return {
    status: status.success ? status.data : null,
    tags: normalizeTags(search.get('tags')?.split(',') ?? []),
    sort: sort.success ? sort.data : 'added',
  };
}

/** The query string of both the screen and the API. A default value is left out. */
export function librarySearch({ status, tags, sort }: LibraryParams): URLSearchParams {
  const search = new URLSearchParams();
  if (status) search.set('status', status);
  if (tags.length > 0) search.set('tags', normalizeTags(tags).join(','));
  if (sort !== 'added') search.set('sort', sort);
  return search;
}

export function libraryHref(params: LibraryParams): string {
  const query = librarySearch(params).toString();
  return query ? `${LIBRARY_ROUTE}?${query}` : LIBRARY_ROUTE;
}
