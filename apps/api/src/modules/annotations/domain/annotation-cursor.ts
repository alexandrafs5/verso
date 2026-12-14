/**
 * The cursor of `GET /v1/library/{id}/annotations` (SPEC 32). Opaque to clients; it holds the last
 * annotation of the page, so a write between two pages never makes the next one skip or repeat one.
 * Pure: no Nest or Prisma imports.
 */
export type AnnotationPosition = { percentBp: number; createdAt: Date; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeAnnotationCursor({ percentBp, createdAt, id }: AnnotationPosition): string {
  return Buffer.from(
    JSON.stringify({ p: percentBp, c: createdAt.toISOString(), i: id }),
    'utf8',
  ).toString('base64url');
}

/** Returns the position, or null when the cursor is malformed. */
export function decodeAnnotationCursor(cursor: string): AnnotationPosition | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null) return null;
    const { p, c, i } = value as { p?: unknown; c?: unknown; i?: unknown };
    if (typeof p !== 'number' || typeof c !== 'string' || typeof i !== 'string') return null;
    if (!Number.isInteger(p) || p < 0 || p > 10_000 || !UUID.test(i)) return null;
    const createdAt = new Date(c);
    // Only what `encodeAnnotationCursor` writes: other date formats are refused.
    if (Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== c) return null;
    return { percentBp: p, createdAt, id: i };
  } catch {
    return null;
  }
}
