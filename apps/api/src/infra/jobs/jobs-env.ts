import { z } from 'zod';

const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

const jobsEnvSchema = z
  .object({
    NODE_ENV: z.string().optional(),
    // 'false' swaps pg-boss for the in-memory fake (unit tests, unrelated integration tests).
    JOBS_ENABLED: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).default('true')),
    // Shared secret for POST /internal/cron/tick. Unset: every tick is rejected.
    CRON_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    DIRECT_DATABASE_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.CRON_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['CRON_SECRET'],
        message: 'is required in production',
      });
    }
    if (env.JOBS_ENABLED === 'true' && !env.DIRECT_DATABASE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['DIRECT_DATABASE_URL'],
        message: 'is required when JOBS_ENABLED is true',
      });
    }
  });

export type JobsEnv = {
  jobsEnabled: boolean;
  cronSecret: string | undefined;
  directDatabaseUrl: string | undefined;
};

/** Validates the jobs env vars. Throws a readable error so a malformed value fails the boot. */
export function loadJobsEnv(source: NodeJS.ProcessEnv = process.env): JobsEnv {
  const result = jobsEnvSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid jobs environment: ${details}`);
  }
  return {
    jobsEnabled: result.data.JOBS_ENABLED === 'true',
    cronSecret: result.data.CRON_SECRET,
    directDatabaseUrl: result.data.DIRECT_DATABASE_URL,
  };
}
