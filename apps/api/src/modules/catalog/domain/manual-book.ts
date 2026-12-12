import { randomUUID } from 'node:crypto';
import type { ManualCoverUploadRequest } from '@verso/shared';
import { parseIsbn } from './catalog-ref';

const COVER_ROOT = 'covers';
const COVER_EXTENSION: Record<ManualCoverUploadRequest['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Single spaces, no edges. */
export const squeeze = (value: string): string => value.trim().replace(/\s+/g, ' ');

/**
 * Trims and squeezes names, drops blanks and drops later duplicates (ignoring case), keeping the
 * order of the form.
 */
export function normalizeAuthors(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const name = squeeze(raw);
    const key = name.toLowerCase();
    if (name === '' || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

/** The newest year a manual book may have: next year (announced books). */
export const maxManualYear = (now: Date): number => now.getUTCFullYear() + 1;

function isbn10CheckDigit(first9: string): string {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += (10 - i) * Number(first9[i]);
  const check = (11 - (sum % 11)) % 11;
  return check === 10 ? 'X' : String(check);
}

function isbn13CheckDigit(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return String((10 - (sum % 10)) % 10);
}

export type ManualIsbn = { isbn10: string | null; isbn13: string };

/**
 * Checks length and checksum and returns both forms. A valid ISBN-10 is converted to ISBN-13
 * (prefix 978), which is the column the unique index guards. An ISBN-13 gives `isbn10` only when
 * it starts with 978. Null for anything invalid.
 */
export function parseManualIsbn(input: string): ManualIsbn | null {
  const value = parseIsbn(input);
  if (value === null) return null;
  if (value.length === 10) {
    if (isbn10CheckDigit(value.slice(0, 9)) !== value[9]) return null;
    const first12 = `978${value.slice(0, 9)}`;
    return { isbn10: value, isbn13: `${first12}${isbn13CheckDigit(first12)}` };
  }
  if (isbn13CheckDigit(value.slice(0, 12)) !== value[12]) return null;
  if (!value.startsWith('978')) return { isbn10: null, isbn13: value };
  const first9 = value.slice(3, 12);
  return { isbn10: `${first9}${isbn10CheckDigit(first9)}`, isbn13: value };
}

/** The API builds cover paths; the client never chooses one. */
export function buildCoverPath(
  userId: string,
  contentType: ManualCoverUploadRequest['contentType'],
  id: string = randomUUID(),
): string {
  return `${COVER_ROOT}/${userId}/${id}.${COVER_EXTENSION[contentType]}`;
}

/** True only for `covers/{userId}/{name}.{jpg|png|webp}` with a single safe segment after the user folder. */
export function isCoverPathOwnedBy(userId: string, path: string): boolean {
  const prefix = `${COVER_ROOT}/${userId}/`;
  if (!path.startsWith(prefix)) return false;
  return /^[A-Za-z0-9-]+\.(jpg|png|webp)$/.test(path.slice(prefix.length));
}
