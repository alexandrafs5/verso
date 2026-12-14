import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Regenerates the landing page screenshots (SPEC 58) on the e2e stack. Not a test run.
export default defineConfig({
  ...base,
  testDir: './capture',
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [['list']],
  projects: [{ name: 'capture', use: { ...devices['Desktop Chrome'] } }],
});
