import { expect, test } from '@playwright/test';
import { API_URL, CRON_SECRET } from '../support/env';

// The tick lives outside the /api prefix, so the web proxy does not serve it: call the API directly.
const TASKS = [
  { name: 'maintenance.cleanup', outcome: 'ok' },
  { name: 'import.goodreads', outcome: 'ok' },
];
const TICK = `${API_URL}/internal/cron/tick`;

test.describe('cron tick (M9.1, M9.3)', () => {
  test('answers 200 with the tick time and the cleanup and import tasks for the right secret', async ({
    request,
  }) => {
    const res = await request.post(TICK, { headers: { 'x-cron-secret': CRON_SECRET } });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { ranAt: string; tasks: unknown[] };
    expect(body.tasks).toEqual(TASKS);
    expect(Number.isNaN(Date.parse(body.ranAt))).toBe(false);
  });

  test('a second tick the same day still answers 200 with the same tasks', async ({ request }) => {
    const headers = { 'x-cron-secret': CRON_SECRET };
    expect((await request.post(TICK, { headers })).status()).toBe(200);
    const res = await request.post(TICK, { headers });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { tasks: { name: string; outcome: string }[] };
    expect(body.tasks).toEqual(TASKS);
  });

  test('answers 401 problem+json without the secret', async ({ request }) => {
    const res = await request.post(TICK);
    expect(res.status()).toBe(401);
    expect(res.headers()['content-type']).toContain('application/problem+json');
    expect(((await res.json()) as { code: string }).code).toBe('UNAUTHENTICATED');
  });

  test('answers 401 for a wrong secret', async ({ request }) => {
    const res = await request.post(TICK, { headers: { 'x-cron-secret': 'not-the-secret' } });
    expect(res.status()).toBe(401);
  });

  test('the API booted with pg-boss on and still answers /health', async ({ request }) => {
    const res = await request.get(`${API_URL}/health`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});
