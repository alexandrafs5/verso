import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';
import { E2E_DATABASE_URL } from './env';
import { mutate } from './http';

type Client = {
  connect(): Promise<void>;
  query(sql: string, values: string[]): Promise<{ rowCount: number | null }>;
  end(): Promise<void>;
};

const apiPackage = fileURLToPath(new URL('../../api/package.json', import.meta.url));

/** Makes `follower` an approved follower of `following`, by username, straight in the database. Prefer the follow routes and `answerRequest`. */
export async function approveFollower(follower: string, following: string): Promise<void> {
  const pg = createRequire(apiPackage)('pg') as {
    Client: new (options: { connectionString: string }) => Client;
  };
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `INSERT INTO "Follow" ("followerId", "followingId")
       SELECT a."id", b."id" FROM "User" a, "User" b
       WHERE a."username" = $1 AND b."username" = $2`,
      [follower, following],
    );
    if (rowCount !== 1) throw new Error(`Could not make ${follower} follow ${following}`);
  } finally {
    await client.end();
  }
}

type RequestRow = { requestId: string; username: string };

/** The pending requests to the signed-in user. */
export async function pendingRequests(request: APIRequestContext): Promise<RequestRow[]> {
  const res = await request.get('/api/v1/me/follow-requests');
  if (!res.ok()) throw new Error(`GET follow-requests failed: ${res.status()}`);
  return ((await res.json()) as { items: RequestRow[] }).items;
}

/** The signed-in user answers the pending request of `username` over the API. */
export async function answerRequest(
  request: APIRequestContext,
  username: string,
  answer: 'accept' | 'decline',
): Promise<void> {
  const row = (await pendingRequests(request)).find((item) => item.username === username);
  if (!row) throw new Error(`No pending request from ${username}`);
  await mutate(request, 'POST', `/api/v1/me/follow-requests/${row.requestId}/${answer}`);
}
