/** The public ref of a saved edition: its Open Library key when it has one, else the local id. */
export function editionRefOf(edition: { id: string; olEditionKey: string | null }): string {
  return edition.olEditionKey ? `ol:${edition.olEditionKey}` : edition.id;
}
