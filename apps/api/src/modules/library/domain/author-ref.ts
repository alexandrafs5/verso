/** The public ref of a saved author: its Open Library key when it has one, else the local id. */
export function authorRefOf(author: { id: string; olAuthorKey: string | null }): string {
  return author.olAuthorKey ? `ol:${author.olAuthorKey}` : author.id;
}
