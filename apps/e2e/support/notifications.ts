import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';
import { E2E_DATABASE_URL } from './env';

type Client = {
  connect(): Promise<void>;
  query(sql: string, values: unknown[]): Promise<{ rowCount: number | null }>;
  end(): Promise<void>;
};

const apiPackage = fileURLToPath(new URL('../../api/package.json', import.meta.url));

export type SystemType = 'IMPORT_FINISHED' | 'MANUAL_BOOK_APPROVED';

/**
 * Inserts system notifications for `username`, straight in the database: M10.3 and M11.3 own their
 * writers, so there is no route to make them yet (SPEC 48). `ageSeconds` sets the order, oldest last.
 */
export async function insertNotifications(
  username: string,
  rows: Array<{ type: SystemType; data: Record<string, unknown>; ageSeconds?: number }>,
): Promise<void> {
  const pg = createRequire(apiPackage)('pg') as {
    Client: new (options: { connectionString: string }) => Client;
  };
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    for (const row of rows) {
      const { rowCount } = await client.query(
        `INSERT INTO "Notification" ("id", "userId", "type", "data", "createdAt")
         SELECT $1, u."id", $2::"NotificationType", $3::jsonb,
                now() - interval '1 second' * $4
         FROM "User" u WHERE u."username" = $5`,
        [randomUUID(), row.type, JSON.stringify(row.data), row.ageSeconds ?? 0, username],
      );
      if (rowCount !== 1) throw new Error(`Could not notify ${username}`);
    }
  } finally {
    await client.end();
  }
}

type Row = {
  id: string;
  type: string;
  data: Record<string, unknown>;
  readAt: string | null;
  actor: { username: string } | null;
};

/** The signed-in user's first page of notifications. */
export async function notificationsOf(request: APIRequestContext, limit = 50): Promise<Row[]> {
  const res = await request.get(`/api/v1/notifications?limit=${limit}`);
  if (!res.ok()) throw new Error(`GET notifications failed: ${res.status()}`);
  return ((await res.json()) as { items: Row[] }).items;
}

export async function unreadCountOf(request: APIRequestContext): Promise<number> {
  const res = await request.get('/api/v1/notifications/unread-count');
  if (!res.ok()) throw new Error(`GET unread-count failed: ${res.status()}`);
  return ((await res.json()) as { count: number }).count;
}
