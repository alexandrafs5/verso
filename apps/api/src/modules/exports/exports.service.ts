import { Inject, Injectable } from '@nestjs/common';
import type { ExportFormat, LibraryExport } from '@verso/shared';
import { AnnotationsService } from '../annotations/annotations.service.js';
import type { AuthUser } from '../auth/index.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { LibraryExportService } from '../library/library-export.service.js';
import { localToday } from '../reading/domain/local-date.js';
import { ReadingService } from '../reading/reading.service.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { toLibraryCsv } from './domain/library-csv.js';
import { toLibraryExport } from './domain/library-document.js';

export type ExportFile = { filename: string; contentType: string; body: string };

const CONTENT_TYPES: Record<ExportFormat, string> = {
  csv: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8',
};

/** The library file of one user (SPEC 57), built in memory from each owning module's service. */
@Injectable()
export class ExportsService {
  constructor(
    @Inject(LibraryExportService) private readonly library: LibraryExportService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(ReadingService) private readonly readings: ReadingService,
    @Inject(AnnotationsService) private readonly annotations: AnnotationsService,
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}

  async file(user: AuthUser, format: ExportFormat, now: Date = new Date()): Promise<ExportFile> {
    const document = await this.document(user.id, now);
    return {
      filename: `verso-library-${localToday(user.timeZone, now)}.${format}`,
      contentType: CONTENT_TYPES[format],
      body:
        format === 'csv'
          ? toLibraryCsv(document.books, user.timeZone)
          : JSON.stringify(document, null, 2),
    };
  }

  private async document(userId: string, now: Date): Promise<LibraryExport> {
    const [library, readings, annotations, reviews] = await Promise.all([
      this.library.forExport(userId),
      this.readings.forExport(userId),
      this.annotations.forExport(userId),
      this.reviews.forExport(userId),
    ]);
    const catalog = await this.catalog.editionsForExport(
      library.books.map((book) => book.editionId),
    );
    return toLibraryExport({ library, catalog, readings, annotations, reviews }, now);
  }
}
