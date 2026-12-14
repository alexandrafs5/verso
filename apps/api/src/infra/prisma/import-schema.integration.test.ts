import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';

const TAG = `imp${Date.now().toString(36)}`;

describe('Import schema (real Postgres)', () => {
  let prisma: PrismaService;
  let close: () => Promise<void>;

  const user = () =>
    prisma.user.create({
      data: { id: uuidv7(), email: `${TAG}-${uuidv7()}@example.com`, name: `${TAG} user` },
    });
  const job = (userId: string) =>
    prisma.importJob.create({
      data: { id: uuidv7(), userId, source: 'GOODREADS', detectedShelves: [], totalRows: 1 },
    });
  const item = (importJobId: string, rowIndex: number) =>
    prisma.importItem.create({ data: { id: uuidv7(), importJobId, rowIndex, raw: {} } });

  beforeAll(async () => {
    const app = await NestFactory.createApplicationContext(PrismaModule, { logger: false });
    prisma = app.get(PrismaService);
    close = () => app.close();
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { name: { startsWith: TAG } } });
  });

  afterAll(async () => {
    await close();
  });

  it('starts a job awaiting mapping with zero counters and a pending item', async () => {
    const created = await job((await user()).id);
    expect(created).toMatchObject({
      status: 'AWAITING_MAPPING',
      shelfMapping: null,
      processedRows: 0,
      importedCount: 0,
      needsReviewCount: 0,
      heartbeatAt: null,
    });
    expect(await item(created.id, 1)).toMatchObject({ status: 'PENDING', userBookId: null });
  });

  it('keeps one item per row index of a job', async () => {
    const created = await job((await user()).id);
    await item(created.id, 1);
    await expect(item(created.id, 1)).rejects.toMatchObject({ code: 'P2002' });
    await item(created.id, 2);
  });

  it('deletes items with their job, and jobs with their user', async () => {
    const owner = await user();
    const created = await job(owner.id);
    await item(created.id, 1);
    await prisma.importJob.delete({ where: { id: created.id } });
    expect(await prisma.importItem.count({ where: { importJobId: created.id } })).toBe(0);

    const second = await job(owner.id);
    await item(second.id, 1);
    await prisma.user.delete({ where: { id: owner.id } });
    expect(await prisma.importJob.count({ where: { id: second.id } })).toBe(0);
    expect(await prisma.importItem.count({ where: { importJobId: second.id } })).toBe(0);
  });
});
