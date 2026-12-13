import { Inject, Injectable } from '@nestjs/common';
import type { LibraryBooks } from '../exports/domain/library-document.js';
import { LibraryExportRepository } from './library-export.repository.js';

@Injectable()
export class LibraryExportService {
  constructor(@Inject(LibraryExportRepository) private readonly repo: LibraryExportRepository) {}

  async forExport(userId: string): Promise<LibraryBooks> {
    const [books, tags, goals, favorites] = await Promise.all([
      this.repo.books(userId),
      this.repo.tags(userId),
      this.repo.goals(userId),
      this.repo.favorites(userId),
    ]);
    return {
      books: books.map((book) => ({
        userBookId: book.id,
        workId: book.workId,
        editionId: book.editionId,
        status: book.status,
        rating: book.rating,
        addedAt: book.addedAt.toISOString(),
        archivedAt: book.archivedAt?.toISOString() ?? null,
        hiddenFromProfile: book.hiddenFromProfile,
        annotationVisibility: book.annotationVisibility,
        tags: book.tags.map(({ tag }) => tag.name),
      })),
      tags,
      goals,
      favorites,
    };
  }
}
