import { describe, expect, it } from 'vitest';
import { loadJobsEnv } from './jobs-env.js';

const DB = 'postgresql://verso:verso@localhost:5432/verso';

describe('loadJobsEnv', () => {
  it('defaults to enabled with no secret', () => {
    expect(loadJobsEnv({ DIRECT_DATABASE_URL: DB })).toEqual({
      jobsEnabled: true,
      cronSecret: undefined,
      directDatabaseUrl: DB,
    });
  });

  it('turns jobs off with JOBS_ENABLED=false, no database url needed', () => {
    expect(loadJobsEnv({ JOBS_ENABLED: 'false' }).jobsEnabled).toBe(false);
  });

  it('treats an empty CRON_SECRET as unset', () => {
    expect(loadJobsEnv({ DIRECT_DATABASE_URL: DB, CRON_SECRET: '' }).cronSecret).toBeUndefined();
  });

  it('accepts a short placeholder secret outside production', () => {
    expect(loadJobsEnv({ DIRECT_DATABASE_URL: DB, CRON_SECRET: 'change-me' }).cronSecret).toBe(
      'change-me',
    );
  });

  it('rejects a CRON_SECRET shorter than 16 characters in production', () => {
    expect(() =>
      loadJobsEnv({ NODE_ENV: 'production', DIRECT_DATABASE_URL: DB, CRON_SECRET: 'change-me' }),
    ).toThrow(/CRON_SECRET/);
  });

  it('rejects an unknown JOBS_ENABLED value', () => {
    expect(() => loadJobsEnv({ DIRECT_DATABASE_URL: DB, JOBS_ENABLED: 'yes' })).toThrow(
      /JOBS_ENABLED/,
    );
  });

  it('requires CRON_SECRET in production', () => {
    expect(() => loadJobsEnv({ NODE_ENV: 'production', DIRECT_DATABASE_URL: DB })).toThrow(
      /CRON_SECRET: is required in production/,
    );
    expect(
      loadJobsEnv({
        NODE_ENV: 'production',
        DIRECT_DATABASE_URL: DB,
        CRON_SECRET: 'a-long-enough-secret',
      }).cronSecret,
    ).toBe('a-long-enough-secret');
  });

  it('requires DIRECT_DATABASE_URL when jobs are enabled', () => {
    expect(() => loadJobsEnv({})).toThrow(/DIRECT_DATABASE_URL/);
  });
});
