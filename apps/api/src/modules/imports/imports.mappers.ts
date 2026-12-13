import {
  type DetectedShelf,
  type ImportJobDto,
  detectedShelfSchema,
  IMPORT_REVIEW_REASONS,
  type ImportReviewItem,
  shelfTargetSchema,
} from '@verso/shared';
import { z } from 'zod';
import { ShelfDetector } from './domain/shelf-detector.js';
import type { ShelfMapping } from './domain/shelf-mapper.js';
import type { ImportJobRow, ReviewItemRow } from './imports.repository.js';

const shelfMappingSchema = z.record(z.string(), shelfTargetSchema);
const detectedShelvesSchema = z.array(detectedShelfSchema);
const detector = new ShelfDetector();

/** The stored mapping of a job. Throws when it is not a valid mapping. */
export const parseShelfMapping = (stored: unknown): ShelfMapping =>
  shelfMappingSchema.parse(stored);

export const readDetectedShelves = (row: ImportJobRow): DetectedShelf[] =>
  detectedShelvesSchema.parse(row.detectedShelves);

/** The stored mapping when confirmed, else the default for the detected shelves. */
export function effectiveMapping(row: ImportJobRow, shelves: DetectedShelf[]): ShelfMapping {
  return row.shelfMapping === null
    ? detector.defaultMapping(shelves)
    : shelfMappingSchema.parse(row.shelfMapping);
}

export type ItemCounts = { total: number; skipped: number };

const FINISHED = new Set<ImportJobDto['status']>(['COMPLETED', 'FAILED']);

export function toImportJobDto(row: ImportJobRow, items: ItemCounts): ImportJobDto {
  const detected = readDetectedShelves(row);
  const mapping = effectiveMapping(row, detected);
  return {
    id: row.id,
    source: 'GOODREADS',
    status: row.status,
    totalRows: row.totalRows,
    processedRows: row.processedRows,
    importedCount: row.importedCount,
    needsReviewCount: row.needsReviewCount,
    skippedCount: items.skipped,
    error: row.error,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    reviewExpired: FINISHED.has(row.status) && items.total === 0,
    shelves: detected.map((shelf) => ({
      ...shelf,
      target: mapping[shelf.key] ?? { kind: 'TAG' },
    })),
  };
}

const reviewRowSchema = z.object({
  title: z.string(),
  author: z.string(),
  isbn10: z.string().nullable(),
  isbn13: z.string().nullable(),
  exclusiveShelf: z.string(),
});
const reasonSchema = z.enum(IMPORT_REVIEW_REASONS).catch('IMPORT_ERROR');

export function toReviewItem(item: ReviewItemRow): ImportReviewItem {
  const row = reviewRowSchema.parse(item.raw);
  return {
    id: item.id,
    title: row.title,
    author: row.author,
    isbn: row.isbn13 ?? row.isbn10,
    shelf: row.exclusiveShelf,
    reason: reasonSchema.parse(item.message),
  };
}
