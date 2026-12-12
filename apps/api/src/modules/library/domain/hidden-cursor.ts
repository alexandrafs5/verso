/**
 * The cursor of `GET /v1/library/hidden` (SPEC 44). Opaque to clients; it holds the last book of
 * the page, so an unhide or delete between two pages never makes the next one skip a book.
 * Pure: no Nest or Prisma imports.
 */
export type HiddenPosition = { addedAt: Date; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeHiddenCursor({ addedAt, id }: HiddenPosition): string {
  return Buffer.from(JSON.stringify({ a: addedAt.toISOString(), i: id }), 'utf8').toString(
    'base64url',
  );
}

/** Returns the position, or null when the cursor is malformed. */
export function decodeHiddenCursor(cursor: string): HiddenPosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { a, i } = value as { a?: unknown; i?: unknown };
    if (typeof a !== 'string' || typeof i !== 'string' || !UUID.test(i)) return null;
    const addedAt = new Date(a);
    // Only what `encodeHiddenCursor` writes: other date formats are refused.
    if (Number.isNaN(addedAt.getTime()) || addedAt.toISOString() !== a) return null;
    return { addedAt, id: i };
  } catch {
    return null;
  }
}
