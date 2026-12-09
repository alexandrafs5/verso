import type { LocalDate } from './reading-lifecycle.js';

/**
 * The cursor of `GET /v1/library/{id}/sessions` (SPEC 26). Opaque to clients; it holds the last
 * session of the page, so a write between two pages never makes the next one skip or repeat one.
 * Pure: no Nest or Prisma imports.
 */
export type SessionPosition = { localDate: LocalDate; createdAt: Date; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function encodeSessionCursor({ localDate, createdAt, id }: SessionPosition): string {
  return Buffer.from(
    JSON.stringify({ d: localDate, c: createdAt.toISOString(), i: id }),
    'utf8',
  ).toString('base64url');
}

/** Returns the position, or null when the cursor is malformed. */
export function decodeSessionCursor(cursor: string): SessionPosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { d, c, i } = value as { d?: unknown; c?: unknown; i?: unknown };
    if (typeof d !== 'string' || typeof c !== 'string' || typeof i !== 'string') return null;
    if (!DATE.test(d) || !UUID.test(i)) return null;
    const createdAt = new Date(c);
    // Only what `encodeSessionCursor` writes: other date formats are refused.
    if (Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== c) return null;
    if (Number.isNaN(new Date(`${d}T00:00:00.000Z`).getTime())) return null;
    return { localDate: d, createdAt, id: i };
  } catch {
    return null;
  }
}
