import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';

const TAG = `an${Date.now().toString(36)}`;

describe('Annotation schema (real Postgres)', () => {
  let prisma: PrismaService;
  let close: () => Promise<void>;

  const userBook = async () => {
    const user = await prisma.user.create({
      data: { id: uuidv7(), email: `${TAG}-${uuidv7()}@example.com`, name: `${TAG} user` },
    });
    const work = await prisma.work.create({ data: { id: uuidv7(), title: `${TAG} work` } });
    const edition = await prisma.edition.create({
      data: { id: uuidv7(), workId: work.id, title: `${TAG} ed` },
    });
    return prisma.userBook.create({
      data: {
        id: uuidv7(),
        userId: user.id,
        workId: work.id,
        editionId: edition.id,
        status: 'READING',
      },
    });
  };
  const annotation = (
    book: { id: string; userId: string },
    extra: Partial<Prisma.AnnotationUncheckedCreateInput> = {},
  ) =>
    prisma.annotation.create({
      data: {
        id: uuidv7(),
        userBookId: book.id,
        userId: book.userId,
        type: 'BOOKMARK',
        page: 80,
        ...extra,
      },
    });
  const note = (parent: { id: string; userId: string }, body = 'A thought') =>
    prisma.note.create({
      data: { id: uuidv7(), annotationId: parent.id, userId: parent.userId, body },
    });
  const counts = async (annotationId: string) => ({
    annotations: await prisma.annotation.count({ where: { id: annotationId } }),
    notes: await prisma.note.count({ where: { annotationId } }),
  });

  beforeAll(async () => {
    const app = await NestFactory.createApplicationContext(PrismaModule, { logger: false });
    prisma = app.get(PrismaService);
    close = () => app.close();
  });

  afterEach(async () => {
    const mine = { title: { startsWith: TAG } };
    // Deleting the users cascades to their books, annotations and notes.
    await prisma.user.deleteMany({ where: { name: { startsWith: TAG } } });
    await prisma.edition.deleteMany({ where: mine });
    await prisma.work.deleteMany({ where: mine });
  });

  afterAll(async () => {
    await close();
  });

  it('starts inherited and not favorite', async () => {
    const book = await userBook();
    const created = await annotation(book);
    expect(created).toMatchObject({ visibility: 'INHERIT', isFavorite: false });
    expect(await note(created)).toMatchObject({ visibility: 'INHERIT' });
  });

  it('needs a page or a percent', async () => {
    const book = await userBook();
    await expect(annotation(book, { page: null })).rejects.toThrow(/Annotation_position_check/);
    await expect(annotation(book, { page: 0 })).resolves.toBeDefined();
    await expect(annotation(book, { page: null, percentBp: 0 })).resolves.toBeDefined();
    await expect(annotation(book, { page: null, percentBp: 10000 })).resolves.toBeDefined();
  });

  it('rejects a position out of range', async () => {
    const book = await userBook();
    await expect(annotation(book, { page: -1 })).rejects.toThrow(/Annotation_page_check/);
    for (const percentBp of [-1, 10001]) {
      await expect(annotation(book, { percentBp })).rejects.toThrow(/Annotation_percentBp_check/);
    }
  });

  it('wants text on a highlight and none on a bookmark', async () => {
    const book = await userBook();
    for (const text of [null, '', ' \n\t']) {
      await expect(annotation(book, { type: 'HIGHLIGHT', text })).rejects.toThrow(
        /Annotation_text_check/,
      );
    }
    await expect(annotation(book, { text: 'quote' })).rejects.toThrow(/Annotation_text_check/);
    await expect(annotation(book, { type: 'HIGHLIGHT', text: 'quote' })).resolves.toBeDefined();
  });

  it('holds several notes and rejects a blank one', async () => {
    const created = await annotation(await userBook());
    await expect(note(created, ' \n')).rejects.toThrow(/Note_body_check/);
    await note(created);
    await note(created);
    expect(await counts(created.id)).toEqual({ annotations: 1, notes: 2 });
  });

  it.each([
    ['annotation', (a: { id: string }) => prisma.annotation.delete({ where: { id: a.id } })],
    [
      'book',
      (a: { userBookId: string }) => prisma.userBook.delete({ where: { id: a.userBookId } }),
    ],
    ['user', (a: { userId: string }) => prisma.user.delete({ where: { id: a.userId } })],
  ])('goes away with its %s', async (_name, remove) => {
    const created = await annotation(await userBook());
    await note(created);
    await remove(created);
    expect(await counts(created.id)).toEqual({ annotations: 0, notes: 0 });
  });
});
