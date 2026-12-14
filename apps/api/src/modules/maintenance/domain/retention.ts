export const NOTIFICATION_RETENTION_DAYS = 90;

/** The review list of a Goodreads import lives this long after the job ends (SPEC 56). */
export const IMPORT_ITEM_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Notifications created before this instant are deleted. Plain UTC arithmetic, no time zone. */
export function notificationCutoff(now: Date): Date {
  return new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS);
}

/** Items of import jobs finished before this instant are deleted. */
export function importItemCutoff(now: Date): Date {
  return new Date(now.getTime() - IMPORT_ITEM_RETENTION_DAYS * DAY_MS);
}
