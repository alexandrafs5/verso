// Applies migrations to the dedicated e2e database (created on first run). Runs before the API
// starts (see playwright.config.ts). Non-destructive: every test registers its own unique user,
// so the database never needs a reset. To start clean, drop `verso_e2e` yourself.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const url = process.env.E2E_DATABASE_URL;
if (!url) throw new Error('E2E_DATABASE_URL is required');
const apiDir = fileURLToPath(new URL('../../api', import.meta.url));

execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
  cwd: apiDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url },
});

// The catalog cache outlives runs, so a changed fake catalog would be hidden by stale answers.
// Clear only that table, and only in a database whose name ends in `_e2e`.
const { createRequire } = await import('node:module');
const { Client } = createRequire(`${apiDir}/package.json`)('pg');
if (!/_e2e$/.test(new URL(url).pathname.slice(1))) {
  throw new Error('Refusing to touch a database that is not named *_e2e');
}
const client = new Client({ connectionString: url });
await client.connect();
await client.query('DELETE FROM "ExternalCache"');
await client.end();
