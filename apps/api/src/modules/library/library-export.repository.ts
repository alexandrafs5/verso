import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

/** Prisma only: everything of one user that the library owns, for the export (SPEC 57). */
@Injectable()
export class LibraryExportRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Every book, archived and hidden included, oldest first. */
  books(userId: string) {
    return this.prisma.userBook.findMany({
      where: { userId },
      orderBy: [{ addedAt: 'asc' }, { id: 'asc' }],
      include: { tags: { orderBy: { tag: { name: 'asc' } }, include: { tag: true } } },
    });
  }

  tags(userId: string) {
    return this.prisma.tag.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: { name: true, color: true },
    });
  }

  goals(userId: string) {
    return this.prisma.yearlyGoal.findMany({
      where: { userId },
      orderBy: { year: 'asc' },
      select: { year: true, targetBooks: true },
    });
  }

  favorites(userId: string) {
    return this.prisma.profileFavorite.findMany({
      where: { userId },
      orderBy: { position: 'asc' },
      select: { position: true, workId: true },
    });
  }
}
