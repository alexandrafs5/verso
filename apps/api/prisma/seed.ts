import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { seedGenres } from '../src/infra/prisma/genre-seed.js';
import { isLocalDatabase, SAMPLE_PASSWORD, seedSample } from '../src/infra/prisma/sample-seed.js';

// Genres everywhere; sample users and books on a local database only (ARCHITECTURE.md §13).
// Keep it idempotent.
async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await prisma.$queryRaw`SELECT 1`;
    await seedGenres(prisma);
    console.log('Seed: genres done.');

    if (!isLocalDatabase(connectionString, process.env['NODE_ENV'])) return;
    const created = await seedSample(prisma);
    console.log(
      created
        ? `Seed: sample data done. Sign in as maria@verso.local / ${SAMPLE_PASSWORD}`
        : 'Seed: sample data already there.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
