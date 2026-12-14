import { z } from 'zod';

const schema = z.object({
  IMPORT_ROW_INTERVAL_MS: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(0).default(1000),
  ),
});

/** Pause between two rows of an import, in ms. Throws a readable error so a bad value fails the boot. */
export function loadImportRowIntervalMs(source: NodeJS.ProcessEnv = process.env): number {
  const result = schema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid imports environment: ${details}`);
  }
  return result.data.IMPORT_ROW_INTERVAL_MS;
}
