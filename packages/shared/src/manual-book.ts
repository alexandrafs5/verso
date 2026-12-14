import { z } from 'zod';
import { GENRES } from './genres';

/** Manual books (SPEC 50). Cover upload mirrors the avatar upload (SPEC 11). */
export const MANUAL_COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MANUAL_COVER_MAX_BYTES = 2 * 1024 * 1024;
export const MANUAL_MAX_AUTHORS = 10;
export const MANUAL_MAX_GENRES = 5;

const GENRE_SLUGS = GENRES.map((genre) => genre.slug) as [string, ...string[]];

export const manualCoverUploadRequestSchema = z.object({
  contentType: z.enum(MANUAL_COVER_TYPES),
  size: z.number().int().positive().max(MANUAL_COVER_MAX_BYTES),
});

export const createManualBookSchema = z.object({
  title: z.string().trim().min(1).max(300),
  authors: z.array(z.string().trim().min(1).max(200)).min(1).max(MANUAL_MAX_AUTHORS),
  pageCount: z.number().int().min(1).max(99999).optional(),
  /** ISBN-10 or ISBN-13, hyphens allowed. The API checks the checksum. */
  isbn: z.string().trim().min(1).max(20).optional(),
  publisher: z.string().trim().min(1).max(200).optional(),
  /** Not after next year: the API checks it against the clock. */
  year: z.number().int().min(1).max(9999).optional(),
  /** ISO 639-1. */
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .optional(),
  description: z.string().trim().min(1).max(5000).optional(),
  genres: z.array(z.enum(GENRE_SLUGS)).max(MANUAL_MAX_GENRES).optional(),
  series: z
    .object({
      name: z.string().trim().min(1).max(200),
      position: z.number().min(0).max(9999).optional(),
    })
    .optional(),
  /** A path issued by `cover-upload-url`. */
  coverPath: z.string().min(1).max(300).optional(),
});

export const manualBookCreatedSchema = z.object({
  workRef: z.string(),
  editionRef: z.string(),
});

export type ManualCoverUploadRequest = z.infer<typeof manualCoverUploadRequestSchema>;
export type CreateManualBookInput = z.infer<typeof createManualBookSchema>;
export type ManualBookCreated = z.infer<typeof manualBookCreatedSchema>;
