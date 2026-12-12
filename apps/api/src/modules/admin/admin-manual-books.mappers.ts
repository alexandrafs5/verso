import type { AdminManualBookDetail, AdminManualBookItem } from '@verso/shared';
import type { AdminWorkRow } from './admin-manual-books.repository.js';

export function toItem(row: AdminWorkRow): AdminManualBookItem {
  return {
    workRef: row.id,
    title: row.title,
    authors: row.authors.map((link) => link.author.name),
    coverUrl: row.editions[0]?.coverUrl ?? null,
    creator: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    userCount: row._count.userBooks,
  };
}

export function toDetail(row: AdminWorkRow): AdminManualBookDetail {
  const edition = row.editions[0];
  return {
    ...toItem(row),
    reviewStatus: row.reviewStatus === 'REJECTED' ? 'REJECTED' : 'PENDING',
    description: row.description,
    firstPublishYear: row.firstPublishYear,
    editionRef: edition?.id ?? '',
    isbn13: edition?.isbn13 ?? null,
    publisher: edition?.publisher ?? null,
    pageCount: edition?.pageCount ?? null,
    language: edition?.language ?? null,
    genres: row.genres.map((link) => link.genre.slug),
    series: row.series
      ? {
          name: row.series.name,
          position: row.seriesPosition === null ? null : Number(row.seriesPosition),
        }
      : null,
  };
}
