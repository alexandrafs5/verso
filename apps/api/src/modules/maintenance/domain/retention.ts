export const NOTIFICATION_RETENTION_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Notifications created before this instant are deleted. Plain UTC arithmetic, no time zone. */
export function notificationCutoff(now: Date): Date {
  return new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS);
}
