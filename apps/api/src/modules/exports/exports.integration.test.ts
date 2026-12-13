import { libraryExportSchema, problemSchema } from '@verso/shared';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RATE_LIMITS } from '../../common/rate-limit/rate-limit.js';
import { GoodreadsCsvParser } from '../imports/domain/goodreads-csv-parser.js';
import { type AdminTestApp, bootAdminApp } from '../admin/admin.test-support.js';

const DOMAIN = '@v1-exports.local';
const at = new Date('2026-03-04T12:00:00.000Z');

describe('Library export (HTTP, real Postgres)', () => {
  let t: AdminTestApp;
  let alice: { cookie: string; id: string };
  let bob: { cookie: string; id: string };
  const workIds: string[] = [];

  const exportAs = (cookie: string | undefined, query = '?format=json') => {
    const req = request(t.server).get(`/api/v1/me/export${query}`);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  /** One book with a reading, a session, a highlight with a note, a review and a tag. */
  const seedBook = async (userId: string, title: string, archived = false) => {
    const workId = uuidv7();
    const editionId = uuidv7();
    workIds.push(workId);
    await t.prisma.work.create({ data: { id: workId, title } });
    await t.prisma.edition.create({ data: { id: editionId, workId, title, pageCount: 100 } });
    await t.prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId,
        workId,
        editionId,
        status: 'READ',
        rating: 80,
        hiddenFromProfile: archived,
        archivedAt: archived ? at : null,
        review: {
          create: { id: uuidv7(), userId, workId, body: `Review of ${title}` },
        },
        tags: {
          create: {
            tag: { create: { id: uuidv7(), userId, name: `tag ${title}`, color: 'SLATE' } },
          },
        },
        readings: {
          create: {
            id: uuidv7(),
            number: 1,
            state: 'FINISHED',
            finishedOn: new Date('2026-03-04'),
            percentBp: 10000,
            sessions: {
              create: {
                id: uuidv7(),
                userId,
                localDate: new Date('2026-03-04'),
                fromPercentBp: 0,
                toPercentBp: 10000,
                pagesRead: 100,
              },
            },
          },
        },
        annotations: {
          create: {
            id: uuidv7(),
            userId,
            type: 'HIGHLIGHT',
            page: 3,
            percentBp: 300,
            text: `Line of ${title}`,
            notes: { create: { id: uuidv7(), userId, body: `Note on ${title}` } },
          },
        },
      },
    });
    return workId;
  };

  beforeAll(async () => {
    t = await bootAdminApp(DOMAIN);
    alice = await t.createSession();
    bob = await t.createSession();
    const first = await seedBook(alice.id, 'Alpha');
    await seedBook(alice.id, 'Beta', true);
    await seedBook(bob.id, 'Secret');
    await t.prisma.yearlyGoal.create({
      data: { userId: alice.id, year: 2026, targetBooks: 12 },
    });
    await t.prisma.profileFavorite.create({
      data: { userId: alice.id, workId: first, position: 1 },
    });
  });

  afterAll(async () => {
    await t.cleanUsers();
    await t.prisma.work.deleteMany({ where: { id: { in: workIds } } });
    await t.app.close();
  });

  it('downloads everything of the caller as JSON, and nothing of another user', async () => {
    const res = await exportAs(alice.cookie);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="verso-library-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const file = libraryExportSchema.parse(res.body);
    expect(file.books.map((book) => book.title)).toEqual(['Alpha', 'Beta']);
    expect(file.books[0]).toMatchObject({
      rating: 80,
      tags: ['tag Alpha'],
      review: { body: 'Review of Alpha' },
      readings: [{ finishedOn: '2026-03-04', sessions: [{ pagesRead: 100 }] }],
      annotations: [{ text: 'Line of Alpha', notes: [{ body: 'Note on Alpha' }] }],
    });
    expect(file.books[1]).toMatchObject({
      archivedAt: at.toISOString(),
      hiddenFromProfile: true,
    });
    expect(file.goals).toEqual([{ year: 2026, targetBooks: 12 }]);
    expect(file.favorites).toEqual([{ position: 1, title: 'Alpha' }]);
    expect(res.text).not.toContain('Secret');
  });

  it('downloads one CSV row per book of the caller', async () => {
    const res = await exportAs(alice.cookie, '?format=csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toContain('.csv"');
    const { rows, errors } = new GoodreadsCsvParser().parse(res.text);
    expect(errors).toEqual([]);
    expect(rows.map((row) => row.title)).toEqual(['Alpha', 'Beta']);
    expect(res.text).not.toContain('Secret');
  });

  it('answers an empty library with valid files', async () => {
    const carol = await t.createSession();
    const json = await exportAs(carol.cookie);
    expect(libraryExportSchema.parse(json.body)).toMatchObject({ books: [], tags: [] });
    const csv = await exportAs(carol.cookie, '?format=csv');
    expect(new GoodreadsCsvParser().parse(csv.text).rows).toEqual([]);
  });

  it('rejects a missing or unknown format', async () => {
    for (const query of ['', '?format=xml']) {
      const res = await exportAs(alice.cookie, query);
      expect(res.status).toBe(400);
      expect(problemSchema.parse(res.body).code).toBe('VALIDATION_ERROR');
    }
  });

  it('needs a session', async () => {
    const res = await exportAs(undefined);
    expect(res.status).toBe(401);
  });

  it('limits one user without blocking another', async () => {
    const dave = await t.createSession();
    for (let i = 0; i < RATE_LIMITS.export; i++) {
      expect((await exportAs(dave.cookie)).status).toBe(200);
    }
    const res = await exportAs(dave.cookie);
    expect(res.status).toBe(429);
    expect(problemSchema.parse(res.body).code).toBe('RATE_LIMITED');
    expect((await exportAs(bob.cookie)).status).toBe(200);
  });
});
