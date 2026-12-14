/**
 * The cursor of `GET /v1/notifications` (SPEC 48). Opaque to clients; it holds the last row of the
 * page. Pure: no Nest or Prisma.
 */
export type NotificationPosition = { at: Date; id: string };

export function encodeNotificationCursor({ at, id }: NotificationPosition): string {
  return Buffer.from(JSON.stringify({ a: at.toISOString(), i: id }), 'utf8').toString('base64url');
}

/** Returns the position, or null when the cursor is malformed. */
export function decodeNotificationCursor(cursor: string): NotificationPosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { a, i } = value as { a?: unknown; i?: unknown };
    if (typeof a !== 'string' || typeof i !== 'string' || i.length === 0 || i.length > 64) {
      return null;
    }
    const at = new Date(a);
    if (Number.isNaN(at.getTime()) || at.toISOString() !== a) return null;
    return { at, id: i };
  } catch {
    return null;
  }
}
