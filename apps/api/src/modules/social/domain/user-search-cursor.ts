/**
 * The cursor of the user search (SPEC 44). Opaque to clients; it holds the offset into the ranked
 * order, because the order (exact username, username prefix, name match) has no single column to
 * page by. Pure: no Nest or Prisma.
 */
export function encodeUserSearchCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), 'utf8').toString('base64url');
}

/** Returns the offset, or null when the cursor is malformed. */
export function decodeUserSearchCursor(cursor: string): number | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { o } = value as { o?: unknown };
    if (typeof o !== 'number' || !Number.isSafeInteger(o) || o < 1 || o > 1_000_000) return null;
    return o;
  } catch {
    return null;
  }
}

/** Escapes `\`, `%` and `_` so a LIKE pattern built from user text matches that text only. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
