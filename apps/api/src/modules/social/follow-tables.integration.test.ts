import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../../generated/prisma/client.js';

const EMAIL_DOMAIN = '@follow-tables-test.local';

describe('follow tables (real Postgres)', () => {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'] as string }),
  });
  let counter = 0;

  const createUser = async (): Promise<string> => {
    const id = `follow-${Date.now()}-${counter++}`;
    await prisma.user.create({ data: { id, email: `${id}${EMAIL_DOMAIN}`, name: 'Test User' } });
    return id;
  };

  const removeTestUsers = () =>
    prisma.user.deleteMany({ where: { email: { endsWith: EMAIL_DOMAIN } } });

  beforeAll(removeTestUsers);
  afterAll(async () => {
    await removeTestUsers();
    await prisma.$disconnect();
  });

  it('rejects a second follow of the same pair', async () => {
    const data = { followerId: await createUser(), followingId: await createUser() };
    await prisma.follow.create({ data });
    await expect(prisma.follow.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a second request of the same pair', async () => {
    const pair = { requesterId: await createUser(), targetId: await createUser() };
    await prisma.followRequest.create({ data: { id: `${pair.requesterId}-a`, ...pair } });
    await expect(
      prisma.followRequest.create({ data: { id: `${pair.requesterId}-b`, ...pair } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a self-follow and a self-request', async () => {
    const id = await createUser();
    await expect(
      prisma.follow.create({ data: { followerId: id, followingId: id } }),
    ).rejects.toThrow(/Follow_not_self_check/);
    await expect(
      prisma.followRequest.create({ data: { id: `${id}-self`, requesterId: id, targetId: id } }),
    ).rejects.toThrow(/FollowRequest_not_self_check/);
  });

  it('deletes follows and requests on both sides with the user', async () => {
    const [gone, other] = [await createUser(), await createUser()];
    await prisma.follow.createMany({
      data: [
        { followerId: gone, followingId: other },
        { followerId: other, followingId: gone },
      ],
    });
    await prisma.followRequest.createMany({
      data: [
        { id: `${gone}-out`, requesterId: gone, targetId: other },
        { id: `${gone}-in`, requesterId: other, targetId: gone },
      ],
    });

    await prisma.user.delete({ where: { id: gone } });

    await expect(
      prisma.follow.count({ where: { OR: [{ followerId: gone }, { followingId: gone }] } }),
    ).resolves.toBe(0);
    await expect(
      prisma.followRequest.count({ where: { OR: [{ requesterId: gone }, { targetId: gone }] } }),
    ).resolves.toBe(0);
  });
});
