import { adminMergeResultSchema, problemSchema } from '@verso/shared';
import type request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CATALOG_PROVIDER } from '../../infra/catalog/catalog-provider.js';
import { InMemoryCatalogProvider } from '../../infra/catalog/in-memory-catalog.provider.js';
import { type AdminTestApp, bootAdminApp } from './admin.test-support.js';

const TAG = `mrg${Date.now().toString(36)}`;
const SEED = `${Date.now()}7`;
let counter = 0;
const olKey = (suffix: 'W' | 'M' | 'A') => `OL${SEED}${counter++}${suffix}`;

type Session = { cookie: string; id: string };

describe('Admin manual books: merge (HTTP, real Postgres)', () => {
  let t: AdminTestApp;
  let admin: Session;
  let creator: Session;
  const provider = new InMemoryCatalogProvider();

  const expectProblem = (res: request.Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect(problemSchema.parse(res.body).code).toBe(code);
  };

  const manualBook = async (title: string): Promise<{ workRef: string; editionRef: string }> => {
    const res = await t.post('/books/manual', creator.cookie, {
      title: `${TAG} ${title}`,
      authors: [`${TAG} Ana`],
    });
    expect(res.status).toBe(201);
    return res.body as { workRef: string; editionRef: string };
  };

  /** A public local work with one edition, the usual merge target. */
  const publicWork = async (title: string) => {
    const workId = uuidv7();
    const editionId = uuidv7();
    await t.prisma.work.create({
      data: { id: workId, title: `${TAG} ${title}`, source: 'MANUAL', catalogStatus: 'PUBLIC' },
    });
    await t.prisma.edition.create({
      data: { id: editionId, workId, title: `${TAG} ${title}`, source: 'MANUAL' },
    });
    return { workId, editionId };
  };

  const hold = async (
    userId: string,
    work: { workRef?: string; workId?: string },
    editionId: string,
    status: 'READING' | 'READ' = 'READ',
  ) => {
    const id = uuidv7();
    await t.prisma.userBook.create({
      data: {
        id,
        userId,
        workId: (work.workRef ?? work.workId) as string,
        editionId,
        status,
        rating: 80,
      },
    });
    return id;
  };

  const reading = (userBookId: string, number: number, state: 'IN_PROGRESS' | 'FINISHED') =>
    t.prisma.reading.create({
      data: { id: uuidv7(), userBookId, number, state, percentBp: 0 },
    });

  const merge = (workRef: string, body: object, cookie = admin.cookie) =>
    t.post(`/admin/manual-books/${workRef}/merge`, cookie, body);

  beforeAll(async () => {
    t = await bootAdminApp('@v1-merge.local');
    // The HTTP app has no network: Open Library answers come from an in-memory provider.
    const real = t.app.get<InMemoryCatalogProvider>(CATALOG_PROVIDER);
    for (const method of [
      'searchWorks',
      'getWork',
      'listEditions',
      'getEditionByIsbn',
      'getAuthor',
    ] as const) {
      (real as unknown as Record<string, unknown>)[method] = (...args: unknown[]) =>
        (provider[method] as (...a: unknown[]) => unknown)(...args);
    }
    admin = await t.createSession({ admin: true });
    creator = await t.createSession();
  });

  afterAll(async () => {
    await t.cleanUsers();
    await t.prisma.work.deleteMany({ where: { title: { startsWith: TAG } } });
    await t.prisma.author.deleteMany({ where: { name: { startsWith: TAG } } });
    await t.app.close();
  });

  it('moves a holder who did not have the target, keeping everything they logged', async () => {
    const source = await manualBook('Mover');
    const target = await publicWork('Mover target');
    const userBookId = await hold(creator.id, source, source.editionRef);
    const r = await reading(userBookId, 1, 'FINISHED');
    const annotation = await t.prisma.annotation.create({
      data: { id: uuidv7(), userBookId, userId: creator.id, type: 'HIGHLIGHT', page: 3, text: 'x' },
    });
    const review = await t.prisma.review.create({
      data: { id: uuidv7(), userBookId, userId: creator.id, workId: source.workRef, body: 'Good' },
    });
    const tag = await t.prisma.tag.create({
      data: { id: uuidv7(), userId: creator.id, name: `${TAG}t1`, color: 'WINE' },
    });
    await t.prisma.userBookTag.create({ data: { userBookId, tagId: tag.id } });

    const res = await merge(source.workRef, { targetWorkRef: target.workId });
    expect(res.status).toBe(200);
    expect(adminMergeResultSchema.parse(res.body)).toEqual({
      targetWorkRef: target.workId,
      movedUsers: 1,
    });

    const moved = await t.prisma.userBook.findUniqueOrThrow({ where: { id: userBookId } });
    expect(moved).toMatchObject({
      workId: target.workId,
      editionId: target.editionId,
      status: 'READ',
      rating: 80,
    });
    expect(await t.prisma.reading.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({
      userBookId,
      number: 1,
    });
    expect(
      (await t.prisma.annotation.findUniqueOrThrow({ where: { id: annotation.id } })).userBookId,
    ).toBe(userBookId);
    expect((await t.prisma.review.findUniqueOrThrow({ where: { id: review.id } })).workId).toBe(
      target.workId,
    );
    expect(await t.prisma.userBookTag.count({ where: { userBookId } })).toBe(1);

    const src = await t.prisma.work.findUniqueOrThrow({ where: { id: source.workRef } });
    expect(src).toMatchObject({
      reviewStatus: 'MERGED',
      mergedIntoId: target.workId,
      catalogStatus: 'PRIVATE',
    });
    expect(await t.prisma.userBook.count({ where: { workId: source.workRef } })).toBe(0);
    expect(await t.prisma.review.count({ where: { workId: source.workRef } })).toBe(0);
    // The holder now reads the target from their library.
    expect((await t.get(`/works/${target.workId}`, creator.cookie)).status).toBe(200);
  });

  it('folds a holder who already had the target into the target UserBook', async () => {
    const source = await manualBook('Fold');
    const target = await publicWork('Fold target');
    const sBook = await hold(creator.id, source, source.editionRef, 'READING');
    const tBook = await hold(creator.id, target, target.editionId, 'READ');
    await t.prisma.userBook.update({ where: { id: tBook }, data: { rating: 55 } });

    const sOpen = await reading(sBook, 1, 'IN_PROGRESS');
    const sDone = await reading(sBook, 2, 'FINISHED');
    const tOpen = await reading(tBook, 1, 'IN_PROGRESS');
    const tDone = await reading(tBook, 3, 'FINISHED');

    const annotation = await t.prisma.annotation.create({
      data: { id: uuidv7(), userBookId: sBook, userId: creator.id, type: 'BOOKMARK', page: 9 },
    });
    await t.prisma.note.create({
      data: { id: uuidv7(), annotationId: annotation.id, userId: creator.id, body: 'note' },
    });
    // Both have a review: the target one wins.
    await t.prisma.review.create({
      data: {
        id: uuidv7(),
        userBookId: sBook,
        userId: creator.id,
        workId: source.workRef,
        body: 'Source review',
      },
    });
    const keep = await t.prisma.review.create({
      data: {
        id: uuidv7(),
        userBookId: tBook,
        userId: creator.id,
        workId: target.workId,
        body: 'Target review',
      },
    });
    // Tags: one shared, one only on the source.
    const shared = await t.prisma.tag.create({
      data: { id: uuidv7(), userId: creator.id, name: `${TAG}shared`, color: 'WINE' },
    });
    const extra = await t.prisma.tag.create({
      data: { id: uuidv7(), userId: creator.id, name: `${TAG}extra`, color: 'BRASS' },
    });
    await t.prisma.userBookTag.createMany({
      data: [
        { userBookId: sBook, tagId: shared.id },
        { userBookId: sBook, tagId: extra.id },
        { userBookId: tBook, tagId: shared.id },
      ],
    });

    const res = await merge(source.workRef, { targetWorkRef: target.workId });
    expect(res.status).toBe(200);

    expect(await t.prisma.userBook.findUnique({ where: { id: sBook } })).toBeNull();
    expect(await t.prisma.userBook.findUniqueOrThrow({ where: { id: tBook } })).toMatchObject({
      status: 'READ',
      rating: 55,
      editionId: target.editionId,
    });

    const readings = await t.prisma.reading.findMany({
      where: { userBookId: tBook },
      orderBy: { number: 'asc' },
    });
    expect(readings.map((x) => [x.id, x.number, x.state])).toEqual([
      [tOpen.id, 1, 'IN_PROGRESS'],
      [tDone.id, 3, 'FINISHED'],
      [sOpen.id, 4, 'ABANDONED'],
      [sDone.id, 5, 'FINISHED'],
    ]);
    expect(readings.filter((x) => x.state === 'IN_PROGRESS')).toHaveLength(1);

    expect(await t.prisma.annotation.count({ where: { userBookId: tBook } })).toBe(1);
    expect(await t.prisma.note.count({ where: { annotationId: annotation.id } })).toBe(1);

    const reviews = await t.prisma.review.findMany({
      where: { userId: creator.id, workId: target.workId },
    });
    expect(reviews.map((x) => x.id)).toEqual([keep.id]);
    expect(await t.prisma.review.count({ where: { workId: source.workRef } })).toBe(0);

    const tags = await t.prisma.userBookTag.findMany({ where: { userBookId: tBook } });
    expect(tags.map((x) => x.tagId).sort()).toEqual([extra.id, shared.id].sort());
  });

  it('keeps the source open reading open when the target has none, and moves a lone review', async () => {
    const source = await manualBook('Open');
    const target = await publicWork('Open target');
    const sBook = await hold(creator.id, source, source.editionRef, 'READING');
    const tBook = await hold(creator.id, target, target.editionId, 'READ');
    const open = await reading(sBook, 1, 'IN_PROGRESS');
    await reading(tBook, 1, 'FINISHED');
    const review = await t.prisma.review.create({
      data: {
        id: uuidv7(),
        userBookId: sBook,
        userId: creator.id,
        workId: source.workRef,
        body: 'Only one',
      },
    });

    expect((await merge(source.workRef, { targetWorkRef: target.workId })).status).toBe(200);

    expect(await t.prisma.reading.findUniqueOrThrow({ where: { id: open.id } })).toMatchObject({
      userBookId: tBook,
      number: 2,
      state: 'IN_PROGRESS',
    });
    expect(await t.prisma.review.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject({
      userBookId: tBook,
      workId: target.workId,
    });
  });

  it('leaves one favorite when a user favorited both works', async () => {
    const source = await manualBook('Fav');
    const target = await publicWork('Fav target');
    await hold(creator.id, source, source.editionRef);
    await hold(creator.id, target, target.editionId);
    await t.prisma.profileFavorite.createMany({
      data: [
        { userId: creator.id, position: 1, workId: source.workRef },
        { userId: creator.id, position: 2, workId: target.workId },
      ],
    });
    expect((await merge(source.workRef, { targetWorkRef: target.workId })).status).toBe(200);
    const favorites = await t.prisma.profileFavorite.findMany({ where: { userId: creator.id } });
    expect(favorites.map((f) => f.workId)).toEqual([target.workId]);

    // A favorite of the source alone follows to the target.
    const second = await manualBook('Fav only');
    await hold(creator.id, second, second.editionRef);
    await t.prisma.profileFavorite.create({
      data: { userId: creator.id, position: 3, workId: second.workRef },
    });
    const other = await publicWork('Fav target 2');
    expect((await merge(second.workRef, { targetWorkRef: other.workId })).status).toBe(200);
    const moved = await t.prisma.profileFavorite.findUniqueOrThrow({
      where: { userId_position: { userId: creator.id, position: 3 } },
    });
    expect(moved.workId).toBe(other.workId);
  });

  it('saves an Open Library target in the call and merges into it', async () => {
    const source = await manualBook('To OL');
    const userBookId = await hold(creator.id, source, source.editionRef);
    const workKey = olKey('W');
    const authorKey = olKey('A');
    const editionKey = olKey('M');
    provider
      .addAuthor({
        olAuthorKey: authorKey,
        name: `${TAG} Rulfo`,
        bio: null,
        birthYear: null,
        deathYear: null,
        photoUrl: null,
      })
      .addWork({
        olWorkKey: workKey,
        title: `${TAG} Pedro`,
        subtitle: null,
        description: null,
        firstPublishYear: 1955,
        coverUrl: null,
        authorKeys: [authorKey],
        subjects: [],
      })
      .addEdition({
        olEditionKey: editionKey,
        olWorkKey: workKey,
        title: `${TAG} Pedro`,
        isbn10: null,
        isbn13: null,
        publisher: null,
        publishYear: 1955,
        language: 'es',
        pageCount: 100,
        format: 'PAPERBACK',
        coverUrl: null,
        translatedFrom: null,
      });

    const res = await merge(source.workRef, { targetWorkRef: `ol:${workKey}` });
    expect(res.status).toBe(200);
    const saved = await t.prisma.work.findUniqueOrThrow({ where: { olWorkKey: workKey } });
    expect(saved.catalogStatus).toBe('PUBLIC');
    const moved = await t.prisma.userBook.findUniqueOrThrow({ where: { id: userBookId } });
    expect(moved.workId).toBe(saved.id);
    const savedEdition = await t.prisma.edition.findUniqueOrThrow({
      where: { id: moved.editionId },
    });
    expect(savedEdition.olEditionKey).toBe(editionKey);
  });

  it('rejects invalid targets with 409 MERGE_TARGET_INVALID and changes nothing', async () => {
    const source = await manualBook('Bad targets');
    const holderBook = await hold(creator.id, source, source.editionRef);

    const priv = await manualBook('Private target');
    const merged = await manualBook('Merged target');
    await t.prisma.work.update({
      where: { id: merged.workRef },
      data: { reviewStatus: 'MERGED' },
    });

    for (const targetWorkRef of [source.workRef, priv.workRef, merged.workRef]) {
      expectProblem(await merge(source.workRef, { targetWorkRef }), 409, 'MERGE_TARGET_INVALID');
    }
    // A private work of someone else reads as not found: same answer.
    const stranger = await t.createSession();
    const theirs = await t.post('/books/manual', stranger.cookie, {
      title: `${TAG} Stranger`,
      authors: [`${TAG} Ana`],
    });
    expectProblem(
      await merge(source.workRef, { targetWorkRef: (theirs.body as { workRef: string }).workRef }),
      409,
      'MERGE_TARGET_INVALID',
    );
    const unchanged = await t.prisma.work.findUniqueOrThrow({ where: { id: source.workRef } });
    expect(unchanged.reviewStatus).toBe('PENDING');
    expect((await t.prisma.userBook.findUniqueOrThrow({ where: { id: holderBook } })).workId).toBe(
      source.workRef,
    );
  });

  it('rejects a bad ref (400), an edition of another work (422) and a missing body (400)', async () => {
    const source = await manualBook('Bad input');
    const target = await publicWork('Input target');
    const other = await publicWork('Input other');
    expectProblem(await merge(source.workRef, {}), 400, 'VALIDATION_ERROR');
    expectProblem(await merge(source.workRef, { targetWorkRef: 'not-a-ref!' }), 400, 'INVALID_REF');
    expectProblem(
      await merge(source.workRef, {
        targetWorkRef: target.workId,
        targetEditionRef: other.editionId,
      }),
      422,
      'EDITION_NOT_IN_WORK',
    );
    const unchanged = await t.prisma.work.findUniqueOrThrow({ where: { id: source.workRef } });
    expect(unchanged.reviewStatus).toBe('PENDING');
  });

  it('is 409 REVIEW_NOT_PENDING for a book already reviewed and 404 for an unknown one', async () => {
    const source = await manualBook('Already');
    const target = await publicWork('Already target');
    await t.post(`/admin/manual-books/${source.workRef}/reject`, admin.cookie);
    expectProblem(
      await merge(source.workRef, { targetWorkRef: target.workId }),
      409,
      'REVIEW_NOT_PENDING',
    );
    expectProblem(await merge('nope', { targetWorkRef: target.workId }), 404, 'CATALOG_NOT_FOUND');
  });

  it('lets every other holder read the target and nobody read the source after the merge', async () => {
    const source = await manualBook('Access');
    const target = await publicWork('Access target');
    const holder = await t.createSession();
    const bystander = await t.createSession();
    await hold(holder.id, source, source.editionRef);
    // Only the creator can reach a private work, so a bystander cannot read the source.

    expect((await merge(source.workRef, { targetWorkRef: target.workId })).status).toBe(200);
    expect((await t.get(`/works/${target.workId}`, holder.cookie)).status).toBe(200);
    expect((await t.get(`/works/${target.workId}`, bystander.cookie)).status).toBe(200);
    expect((await t.get(`/works/${source.workRef}`, bystander.cookie)).status).toBe(404);
    const library = await t.get('/library', holder.cookie);
    expect(JSON.stringify(library.body)).toContain(target.workId);
    expect(JSON.stringify(library.body)).not.toContain(source.workRef);
  });

  it('lets only one of two simultaneous merges win', async () => {
    const source = await manualBook('Race');
    const a = await publicWork('Race A');
    const b = await publicWork('Race B');
    await hold(creator.id, source, source.editionRef);
    const results = await Promise.all([
      merge(source.workRef, { targetWorkRef: a.workId }),
      merge(source.workRef, { targetWorkRef: b.workId }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});
