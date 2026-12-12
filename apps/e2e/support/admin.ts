import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';
import { E2E_DATABASE_URL } from './env';
import { mutate } from './http';
import { newUser, registerVerified, signInApi, type TestUser } from './users';

type Client = {
  connect(): Promise<void>;
  query(sql: string, values: string[]): Promise<{ rowCount: number | null }>;
  end(): Promise<void>;
};

const apiPackage = fileURLToPath(new URL('../../api/package.json', import.meta.url));

/** Gives a registered user the ADMIN role straight in the database (no route does it). */
async function promoteToAdmin(email: string): Promise<void> {
  const pg = createRequire(apiPackage)('pg') as {
    Client: new (options: { connectionString: string }) => Client;
  };
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = $1`,
      [email],
    );
    if (rowCount !== 1) throw new Error(`Could not promote ${email}`);
  } finally {
    await client.end();
  }
}

/**
 * Registers an onboarded admin and leaves the cookies on `request`. The role is set before the
 * first sign-in, so the session never holds the old one.
 */
export async function createAdminUser(request: APIRequestContext): Promise<TestUser> {
  const user = newUser('admin');
  await registerVerified(request, user);
  await promoteToAdmin(user.email);
  await signInApi(request, user);
  await mutate(request, 'PATCH', '/api/v1/me', { username: user.username });
  await mutate(request, 'POST', '/api/v1/me/onboarding/complete');
  return user;
}

/** The admin queue as the API shows it, for assertions that need no UI. */
export async function pendingTitles(request: APIRequestContext): Promise<string[]> {
  const res = await request.get('/api/v1/admin/manual-books');
  if (!res.ok()) throw new Error(`GET admin manual-books failed: ${res.status()}`);
  return ((await res.json()) as { items: Array<{ title: string }> }).items.map((i) => i.title);
}
