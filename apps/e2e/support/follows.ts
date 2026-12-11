import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { E2E_DATABASE_URL } from './env';

type Client = {
  connect(): Promise<void>;
  query(sql: string, values: string[]): Promise<{ rowCount: number | null }>;
  end(): Promise<void>;
};

const apiPackage = fileURLToPath(new URL('../../api/package.json', import.meta.url));

/**
 * Makes `follower` an approved follower of `following`, by username. Written to the e2e database
 * because no route creates follows yet: replace it with the follow route when M8.3 adds it.
 */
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
