import type { ExportBook, LibraryExport } from '@verso/shared';

/** What each owning module hands over, already in the shape of the file. */
export type LibraryBooks = {
  books: Array<
    Pick<
      ExportBook,
      | 'status'
      | 'rating'
      | 'addedAt'
      | 'archivedAt'
      | 'hiddenFromProfile'
      | 'annotationVisibility'
      | 'tags'
    > & { userBookId: string; workId: string; editionId: string }
  >;
  tags: LibraryExport['tags'];
  goals: LibraryExport['goals'];
  favorites: Array<{ position: number; workId: string }>;
};

export type CatalogBook = Pick<
  ExportBook,
  'title' | 'subtitle' | 'authors' | 'firstPublishYear' | 'edition'
>;

export type ExportParts = {
  library: LibraryBooks;
  /** By edition id. */
  catalog: ReadonlyMap<string, CatalogBook>;
  /** By userBook id, like the two maps below. */
  readings: ReadonlyMap<string, ExportBook['readings']>;
  annotations: ReadonlyMap<string, ExportBook['annotations']>;
  reviews: ReadonlyMap<string, NonNullable<ExportBook['review']>>;
};

/** Joins the parts into the JSON file (SPEC 57). No internal id reaches it. */
export function toLibraryExport(parts: ExportParts, exportedAt: Date): LibraryExport {
  const titles = new Map<string, string>();
  const books = parts.library.books.flatMap(({ userBookId, workId, editionId, ...book }) => {
    const catalog = parts.catalog.get(editionId);
    // A book deleted while the export was being read.
    if (!catalog) return [];
    titles.set(workId, catalog.title);
    return [
      {
        ...catalog,
        ...book,
        review: parts.reviews.get(userBookId) ?? null,
        readings: parts.readings.get(userBookId) ?? [],
        annotations: parts.annotations.get(userBookId) ?? [],
      },
    ];
  });
  return {
    version: 1,
    exportedAt: exportedAt.toISOString(),
    books,
    tags: parts.library.tags,
    goals: parts.library.goals,
    // A favorite of a deleted book can remain; it has no title to show.
    favorites: parts.library.favorites.flatMap(({ position, workId }) => {
      const title = titles.get(workId);
      return title === undefined ? [] : [{ position, title }];
    }),
  };
}
