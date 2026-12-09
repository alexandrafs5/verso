import { z } from 'zod';

export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  NOT_FOUND: 'NOT_FOUND',
  USERNAME_TAKEN: 'USERNAME_TAKEN',
  USERNAME_INVALID: 'USERNAME_INVALID',
  USERNAME_REQUIRED: 'USERNAME_REQUIRED',
  GOAL_YEAR_INVALID: 'GOAL_YEAR_INVALID',
  CATALOG_NOT_FOUND: 'CATALOG_NOT_FOUND',
  CATALOG_UNAVAILABLE: 'CATALOG_UNAVAILABLE',
  INVALID_REF: 'INVALID_REF',
  INVALID_ISBN: 'INVALID_ISBN',
  INVALID_CURSOR: 'INVALID_CURSOR',
  BOOK_ALREADY_IN_LIBRARY: 'BOOK_ALREADY_IN_LIBRARY',
  BOOK_ARCHIVED: 'BOOK_ARCHIVED',
  NO_EDITION_AVAILABLE: 'NO_EDITION_AVAILABLE',
  EDITION_NOT_IN_WORK: 'EDITION_NOT_IN_WORK',
  READING_DATE_IN_FUTURE: 'READING_DATE_IN_FUTURE',
  INVALID_TRANSITION: 'INVALID_TRANSITION',
  TAG_NAME_TAKEN: 'TAG_NAME_TAKEN',
  TAG_LIMIT_REACHED: 'TAG_LIMIT_REACHED',
  TAG_NOT_FOUND: 'TAG_NOT_FOUND',
  RATE_LIMITED: 'RATE_LIMITED',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const problemSchema = z.object({
  type: z.string(), // 'about:blank' by default
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  code: z.nativeEnum(ErrorCode),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(), // VALIDATION_ERROR only
  userBookId: z.string().uuid().optional(), // BOOK_ARCHIVED only
});

export type Problem = z.infer<typeof problemSchema>;
