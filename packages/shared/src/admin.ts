import { z } from 'zod';

// Admin queue of manual books (SPEC 51). The API accepts only these two review states.
export const adminManualBookStatusSchema = z.enum(['PENDING', 'REJECTED']);
export type AdminManualBookStatus = z.infer<typeof adminManualBookStatusSchema>;

export const adminManualBookListQuerySchema = z.object({
  status: adminManualBookStatusSchema.default('PENDING'),
});
export type AdminManualBookListQuery = z.infer<typeof adminManualBookListQuerySchema>;

export const adminManualBookItemSchema = z.object({
  workRef: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
  creator: z
    .object({ id: z.string(), username: z.string().nullable(), name: z.string() })
    .nullable(),
  createdAt: z.string(), // ISO
  userCount: z.number().int(), // UserBook rows on the work, archived included
});
export type AdminManualBookItem = z.infer<typeof adminManualBookItemSchema>;

export const adminManualBookListSchema = z.object({ items: z.array(adminManualBookItemSchema) });
export type AdminManualBookList = z.infer<typeof adminManualBookListSchema>;

export const adminManualBookDetailSchema = adminManualBookItemSchema.extend({
  reviewStatus: adminManualBookStatusSchema,
  description: z.string().nullable(),
  firstPublishYear: z.number().int().nullable(),
  editionRef: z.string(),
  isbn13: z.string().nullable(),
  publisher: z.string().nullable(),
  pageCount: z.number().int().nullable(),
  language: z.string().nullable(),
  genres: z.array(z.string()), // slugs
  series: z.object({ name: z.string(), position: z.number().nullable() }).nullable(),
});
export type AdminManualBookDetail = z.infer<typeof adminManualBookDetailSchema>;

export const adminMergeBodySchema = z.object({
  targetWorkRef: z.string().min(1).max(200),
  targetEditionRef: z.string().min(1).max(200).optional(),
});
export type AdminMergeBody = z.infer<typeof adminMergeBodySchema>;

export const adminMergeResultSchema = z.object({
  targetWorkRef: z.string(),
  movedUsers: z.number().int(),
});
export type AdminMergeResult = z.infer<typeof adminMergeResultSchema>;
