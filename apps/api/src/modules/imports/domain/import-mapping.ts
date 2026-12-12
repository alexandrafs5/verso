import type { DetectedShelf } from '@verso/shared';
import type { ShelfMapping } from './shelf-mapper.js';

export type MappingCheck = { ok: true } | { ok: false; missing: string[]; unknown: string[] };

/** A mapping is valid only when it has exactly the detected shelf keys (SPEC 54). */
export function validateMapping(
  detected: readonly DetectedShelf[],
  mapping: ShelfMapping,
): MappingCheck {
  const keys = new Set(detected.map((shelf) => shelf.key));
  const missing = [...keys].filter((key) => !Object.hasOwn(mapping, key));
  const unknown = Object.keys(mapping).filter((key) => !keys.has(key));
  return missing.length === 0 && unknown.length === 0
    ? { ok: true }
    : { ok: false, missing, unknown };
}
