import { z } from 'zod';
import {
  bookStatusSchema,
  LIBRARY_PAGE_MAX,
  LIBRARY_PAGE_SIZE,
  libraryCountsSchema,
} from './library';
import { visibilitySchema } from './me';
import { workRefSchema } from './refs';

/** What the viewer is to the profile owner. */
export const PROFILE_RELATIONSHIPS = ['SELF', 'FOLLOWING', 'REQUESTED', 'NONE'] as const;
export const profileRelationshipSchema = z.enum(PROFILE_RELATIONSHIPS);

const count = z.number().int().min(0);
const rating = z.number().int().min(0).max(100).nullable();

export const profileBookSchema = z.object({
  /** Always the local work id. */
  workRef: workRefSchema,
  title: z.string(),
  /** Names, in author order. */
  authors: z.array(z.string()),
  coverUrl: z.string().nullable(),
});

/** `GET /v1/users/{username}` (SPEC 41). */
export const profileHeaderSchema = z.object({
  username: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  /** Null also when the viewer cannot see the content. */
  bio: z.string().nullable(),
  profileVisibility: visibilitySchema,
  followerCount: count,
  followingCount: count,
  booksReadThisYear: count,
  relationship: profileRelationshipSchema,
  canViewContent: z.boolean(),
  /** Pinned books in position order, up to four (SPEC 42). Empty when the content is closed. */
  favorites: z.array(profileBookSchema).max(4),
});

/** Query of the profile tabs. */
export const profileListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(LIBRARY_PAGE_MAX).default(LIBRARY_PAGE_SIZE),
});

export const profileLibraryQuerySchema = profileListQuerySchema.extend({
  status: bookStatusSchema.optional(),
});

export const profileLibraryItemSchema = profileBookSchema.extend({
  status: bookStatusSchema,
  rating,
  /** FINISHED readings. */
  readCount: count,
});

export const profileLibraryResponseSchema = z.object({
  items: z.array(profileLibraryItemSchema),
  nextCursor: z.string().nullable(),
  /** Per status, ignoring the status filter. */
  counts: libraryCountsSchema,
});

export const profileReviewSchema = z.object({
  id: z.string().uuid(),
  book: profileBookSchema,
  rating,
  body: z.string(),
  containsSpoilers: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const profileReviewsResponseSchema = z.object({
  items: z.array(profileReviewSchema),
  nextCursor: z.string().nullable(),
});

export const profileNoteSchema = z.object({
  id: z.string().uuid(),
  body: z.string(),
  createdAt: z.string(),
});

export const profileHighlightSchema = z.object({
  id: z.string().uuid(),
  book: profileBookSchema,
  page: z.number().int().nullable(),
  percentBp: z.number().int().nullable(),
  text: z.string(),
  createdAt: z.string(),
  notes: z.array(profileNoteSchema),
});

export const profileHighlightsResponseSchema = z.object({
  items: z.array(profileHighlightSchema),
  nextCursor: z.string().nullable(),
});

export type ProfileRelationship = z.infer<typeof profileRelationshipSchema>;
export type ProfileHeader = z.infer<typeof profileHeaderSchema>;
export type ProfileListQuery = z.infer<typeof profileListQuerySchema>;
export type ProfileLibraryQuery = z.infer<typeof profileLibraryQuerySchema>;
export type ProfileBook = z.infer<typeof profileBookSchema>;
export type ProfileLibraryItem = z.infer<typeof profileLibraryItemSchema>;
export type ProfileLibraryResponse = z.infer<typeof profileLibraryResponseSchema>;
export type ProfileReview = z.infer<typeof profileReviewSchema>;
export type ProfileReviewsResponse = z.infer<typeof profileReviewsResponseSchema>;
export type ProfileNote = z.infer<typeof profileNoteSchema>;
export type ProfileHighlight = z.infer<typeof profileHighlightSchema>;
export type ProfileHighlightsResponse = z.infer<typeof profileHighlightsResponseSchema>;
