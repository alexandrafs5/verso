/**
 * The cursor of `GET /v1/library` (SPEC 22). Opaque to clients; it holds how many books come
 * before the next page. Pure: no Nest or Prisma imports.
 */
export function encodeLibraryCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), 'utf8').toString('base64url');
}

/** Returns the offset, or null when the cursor is malformed. */
export function decodeLibraryCursor(cursor: string): number | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null || !('o' in value)) return null;
    const offset = (value as { o: unknown }).o;
    return typeof offset === 'number' && Number.isSafeInteger(offset) && offset >= 1
      ? offset
      : null;
  } catch {
    return null;
  }
}
