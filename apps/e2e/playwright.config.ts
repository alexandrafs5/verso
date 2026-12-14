import { defineConfig, devices } from '@playwright/test';
import {
  API_PORT,
  API_URL,
  CRON_SECRET,
  E2E_DATABASE_URL,
  OL_PORT,
  OL_URL,
  SMTP_URL,
  WEB_PORT,
  WEB_URL,
} from './support/env';

/**
 * E2E_PROD=1 runs the suite on the production build (compiled API and `next start`), as CI does.
 * The API keeps NODE_ENV=development: production refuses SMTP and the fake catalog.
 */
const prod = process.env['E2E_PROD'] === '1';

const apiCommand = prod
  ? 'pnpm --filter @verso/api build && pnpm --filter @verso/api start'
  : 'pnpm --filter @verso/api exec node --import @swc-node/register/esm-register src/main.ts';

const webCommand = prod
  ? `pnpm --filter @verso/web build && pnpm --filter @verso/web exec next start --port ${WEB_PORT}`
  : `pnpm --filter @verso/web exec next dev --port ${WEB_PORT}`;

const apiEnv = {
  NODE_ENV: 'development',
  PORT: String(API_PORT),
  DATABASE_URL: E2E_DATABASE_URL,
  DIRECT_DATABASE_URL: E2E_DATABASE_URL,
  BETTER_AUTH_SECRET: 'e2e-only-secret-not-used-anywhere-else',
  BETTER_AUTH_URL: WEB_URL,
  WEB_ORIGIN: WEB_URL,
  AUTH_RATE_LIMIT_ENABLED: 'false',
  SMTP_URL,
  EMAIL_FROM: 'Verso <no-reply@verso.local>',
  CRON_SECRET,
  JOBS_ENABLED: 'true',
  // No pause between the rows of a Goodreads import (SPEC 55).
  IMPORT_ROW_INTERVAL_MS: '0',
  OPEN_LIBRARY_BASE_URL: OL_URL,
  OPEN_LIBRARY_CONTACT: 'e2e@verso.local',
  WIKIMEDIA_BASE_URL: `${OL_URL}/wikimedia`,
  // Blank so the cleanup keep-alive never reaches a real Supabase from a local .env.
  SUPABASE_URL: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
  BREVO_API_KEY: '',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
};

export default defineConfig({
  testDir: './tests',
  globalSetup: './support/global-setup.ts',
  // One worker keeps the shared API throttler and Mailpit predictable; tests use unique users.
  workers: process.env['CI'] ? 1 : 2,
  fullyParallel: true,
  retries: process.env['CI'] ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Fixed locale and zone so copy and dates are deterministic.
    locale: 'en-US',
    timezoneId: 'UTC',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /\.mobile\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile',
      testMatch: /\.mobile\.spec\.ts$/,
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: [
    {
      command: 'node support/fake-open-library.mjs',
      url: `${OL_URL}/health`,
      env: { OL_PORT: String(OL_PORT) },
      reuseExistingServer: false,
      timeout: 15_000,
    },
    {
      command: `node support/prepare-db.mjs && ${apiCommand}`,
      url: `${API_URL}/health`,
      env: { ...apiEnv, E2E_DATABASE_URL },
      reuseExistingServer: false,
      timeout: prod ? 300_000 : 120_000,
    },
    {
      command: webCommand,
      url: `${WEB_URL}/sign-in`,
      env: { API_URL, NEXT_DIST_DIR: '.next-e2e', NEXT_TELEMETRY_DISABLED: '1' },
      reuseExistingServer: false,
      timeout: prod ? 600_000 : 180_000,
    },
  ],
});
