import { describe, expect, it } from 'vitest';
import { NOTIFICATION_RETENTION_DAYS, notificationCutoff } from './retention.js';

describe('notificationCutoff', () => {
  it('keeps 90 days of notifications', () => {
    expect(NOTIFICATION_RETENTION_DAYS).toBe(90);
  });

  it('is exactly 90 days before now', () => {
    expect(notificationCutoff(new Date('2026-12-12T03:00:00.000Z')).toISOString()).toBe(
      '2026-09-13T03:00:00.000Z',
    );
  });

  it('crosses a year boundary', () => {
    expect(notificationCutoff(new Date('2026-02-01T00:00:00.000Z')).toISOString()).toBe(
      '2025-11-03T00:00:00.000Z',
    );
  });

  it('does not shift with daylight saving time', () => {
    const now = new Date('2026-03-30T12:00:00.000Z');
    expect(now.getTime() - notificationCutoff(now).getTime()).toBe(90 * 24 * 60 * 60 * 1000);
  });
});
