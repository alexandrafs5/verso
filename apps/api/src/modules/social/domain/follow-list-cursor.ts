/**
 * The cursor of the followers and following lists (SPEC 43). Opaque to clients; it holds the last
 * row of the page. User ids are not UUIDs, so `profile-cursor` does not fit. Pure: no Nest or Prisma.
 */
export type FollowListPosition = { at: Date; id: string };

export function encodeFollowListCursor({ at, id }: FollowListPosition): string {
  return Buffer.from(JSON.stringify({ a: at.toISOString(), i: id }), 'utf8').toString('base64url');
}

/** Returns the position, or null when the cursor is malformed. */
export function decodeFollowListCursor(cursor: string): FollowListPosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { a, i } = value as { a?: unknown; i?: unknown };
    if (typeof a !== 'string' || typeof i !== 'string' || i.length === 0 || i.length > 255) {
      return null;
    }
    const at = new Date(a);
    if (Number.isNaN(at.getTime()) || at.toISOString() !== a) return null;
    return { at, id: i };
  } catch {
    return null;
  }
}
