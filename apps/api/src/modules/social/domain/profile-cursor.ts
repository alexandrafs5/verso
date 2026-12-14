/**
 * The cursor of the profile tabs (SPEC 41). Opaque to clients; it holds the last item of the page,
 * so a change between two pages never makes the next one skip an item. Pure: no Nest or Prisma.
 */
export type ProfilePosition = { at: Date; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeProfileCursor({ at, id }: ProfilePosition): string {
  return Buffer.from(JSON.stringify({ a: at.toISOString(), i: id }), 'utf8').toString('base64url');
}

/** Returns the position, or null when the cursor is malformed. */
export function decodeProfileCursor(cursor: string): ProfilePosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { a, i } = value as { a?: unknown; i?: unknown };
    if (typeof a !== 'string' || typeof i !== 'string' || !UUID.test(i)) return null;
    const at = new Date(a);
    // Only what `encodeProfileCursor` writes: other date formats are refused.
    if (Number.isNaN(at.getTime()) || at.toISOString() !== a) return null;
    return { at, id: i };
  } catch {
    return null;
  }
}
