import { z } from 'zod';

/** The kinds of in-app notification (SPEC 48). The two system kinds have no writer until M10.3 and M11.3. */
export const NOTIFICATION_TYPES = [
  'FOLLOW_REQUEST',
  'NEW_FOLLOWER',
  'FOLLOW_ACCEPTED',
  'IMPORT_FINISHED',
  'MANUAL_BOOK_APPROVED',
] as const;
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);

export const NOTIFICATIONS_PAGE_SIZE = 20;
export const NOTIFICATIONS_PAGE_MAX = 50;
/** The bell dropdown shows this many rows. */
export const NOTIFICATIONS_DROPDOWN_SIZE = 10;

/** Query of `GET /v1/notifications`. */
export const notificationListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(NOTIFICATIONS_PAGE_MAX)
    .default(NOTIFICATIONS_PAGE_SIZE),
});

/** Path param of `POST /v1/notifications/{id}/read`. */
export const notificationIdParamSchema = z.string().min(1).max(64);

export const notificationActorSchema = z.object({
  id: z.string().min(1),
  username: z.string(),
  name: z.string(),
  image: z.string().nullable(),
});

export const notificationItemSchema = z.object({
  id: z.string().min(1),
  type: notificationTypeSchema,
  /** Who caused it. Null for the system kinds. */
  actor: notificationActorSchema.nullable(),
  /** `{ requestId }` for FOLLOW_REQUEST, `{ importId }`, `{ workId, title }` for the system kinds. */
  data: z.record(z.string(), z.unknown()),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});

export const notificationListResponseSchema = z.object({
  items: z.array(notificationItemSchema),
  nextCursor: z.string().nullable(),
});

export const unreadCountResponseSchema = z.object({
  count: z.number().int().min(0),
});

export type NotificationType = z.infer<typeof notificationTypeSchema>;
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
export type NotificationActor = z.infer<typeof notificationActorSchema>;
export type NotificationItem = z.infer<typeof notificationItemSchema>;
export type NotificationListResponse = z.infer<typeof notificationListResponseSchema>;
export type UnreadCountResponse = z.infer<typeof unreadCountResponseSchema>;
