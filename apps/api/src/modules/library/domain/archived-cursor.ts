/**
 * The cursor of `GET /v1/library/archived` (SPEC 24). Opaque to clients; it holds the last book of
 * the page, so a restore or delete between two pages never makes the next one skip a book.
 * Pure: no Nest or Prisma imports.
 */
export type ArchivedPosition = { archivedAt: Date; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeArchivedCursor({ archivedAt, id }: ArchivedPosition): string {
  return Buffer.from(JSON.stringify({ a: archivedAt.toISOString(), i: id }), 'utf8').toString(
    'base64url',
  );
}

/** Returns the position, or null when the cursor is malformed. */
export function decodeArchivedCursor(cursor: string): ArchivedPosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { a, i } = value as { a?: unknown; i?: unknown };
    if (typeof a !== 'string' || typeof i !== 'string' || !UUID.test(i)) return null;
    const archivedAt = new Date(a);
    // Only what `encodeArchivedCursor` writes: other date formats are refused.
    if (Number.isNaN(archivedAt.getTime()) || archivedAt.toISOString() !== a) return null;
    return { archivedAt, id: i };
  } catch {
    return null;
  }
}
