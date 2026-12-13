import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { verifyPassword } from 'better-auth/crypto';
import { v7 as uuid } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedGenres } from './genre-seed.js';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';
import { isLocalDatabase, SAMPLE_PASSWORD, seedSample } from './sample-seed.js';

describe('seedSample (real Postgres)', () => {
  const domain = `seed-${uuid().slice(-12)}.test`;
  const where = { email: { endsWith: `@${domain}` } };
  let prisma: PrismaService;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const ctx = await NestFactory.createApplicationContext(PrismaModule, { logger: false });
    prisma = ctx.get(PrismaService);
    close = () => ctx.close();
    await seedGenres(prisma);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({ where, select: { id: true } });
    const ids = users.map((u) => u.id);
    const works = await prisma.work.findMany({
      where: { createdById: { in: ids } },
      select: { id: true, authors: { select: { authorId: true } } },
    });
    await prisma.user.deleteMany({ where });
    await prisma.work.deleteMany({ where: { id: { in: works.map((w) => w.id) } } });
    await prisma.author.deleteMany({
      where: { id: { in: works.flatMap((w) => w.authors.map((a) => a.authorId)) } },
    });
    await close();
  });

  it('creates an admin and two readers who can sign in, once', async () => {
    await expect(seedSample(prisma, domain)).resolves.toBe(true);
    await expect(seedSample(prisma, domain)).resolves.toBe(false);

    const users = await prisma.user.findMany({
      where,
      include: { accounts: true, userBooks: true, readingSessions: true },
      orderBy: { email: 'asc' },
    });
    expect(users.map((u) => [u.email.split('@')[0], u.role, u.userBooks.length])).toEqual([
      ['admin', 'ADMIN', 0],
      ['maria', 'USER', 3],
      ['tom', 'USER', 1],
    ]);
    expect(users[1]?.readingSessions).toHaveLength(3);
    await expect(
      verifyPassword({ hash: users[1]!.accounts[0]!.password!, password: SAMPLE_PASSWORD }),
    ).resolves.toBe(true);
  });
});

describe('isLocalDatabase', () => {
  it('accepts a local database outside production only', () => {
    const local = 'postgresql://verso:verso@localhost:5432/verso';
    expect(isLocalDatabase(local, undefined)).toBe(true);
    expect(isLocalDatabase(local, 'production')).toBe(false);
    expect(isLocalDatabase('postgresql://u:p@db.neon.tech/verso', 'development')).toBe(false);
  });
});
