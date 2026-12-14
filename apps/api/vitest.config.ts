import 'dotenv/config';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// esbuild does not emit decorator metadata, which Nest DI needs. SWC does.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.test.ts'],
    // Only the pg-boss integration test starts the queue; every app boot in tests uses the fake.
    // A dead address for Wikimedia, so no test reaches the network.
    env: { JOBS_ENABLED: 'false', WIKIMEDIA_BASE_URL: 'http://127.0.0.1:9' },
    exclude: ['dist/**', 'node_modules/**'],
    // Integration tests share one Postgres and run in parallel; 5 s is too tight when the machine is busy.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
