import { type AuthorDetail, mapWorkGenres, type WorkDetail } from '@verso/shared';
import type {
  AuthorEnrichment,
  WorkEnrichment,
} from '../../../infra/enrichment/book-enrichment-provider.js';

/** The same cap as the Open Library subjects (SPEC 18). */
const MAX_GENRES = 30;

/**
 * Which value wins between the catalog and the second source (SPEC 63): its summary and year
 * replace ours; its genres count only when ours give no chip; its series comes first (SPEC 64).
 */
export function applyEnrichment(detail: WorkDetail, extra: WorkEnrichment | null): WorkDetail {
  if (!extra) return detail;
  const added =
    mapWorkGenres(detail.genres).length === 0
      ? mapWorkGenres(extra.genres).flatMap((chip) => (chip.slug ? [chip.subject] : []))
      : [];
  return {
    ...detail,
    description: extra.summary?.text ?? detail.description,
    descriptionSource: extra.summary ? { name: 'WIKIPEDIA', url: extra.summary.url } : null,
    firstPublishYear: extra.year ?? detail.firstPublishYear,
    genres: [...added, ...detail.genres].slice(0, MAX_GENRES),
    series: extra.series
      ? { id: `wd:${extra.series.id}`, name: extra.series.name, position: extra.series.position }
      : detail.series,
  };
}

/** The same rule for an author page (SPEC 65): what the source has replaces ours. */
export function applyAuthorEnrichment(
  author: AuthorDetail,
  extra: AuthorEnrichment | null,
): AuthorDetail {
  if (!extra) return author;
  return {
    ...author,
    bio: extra.summary?.text ?? author.bio,
    bioSource: extra.summary ? { name: 'WIKIPEDIA', url: extra.summary.url } : null,
    photoUrl: extra.photo?.url ?? author.photoUrl,
    photoSource: extra.photo ? { name: 'WIKIMEDIA_COMMONS', url: extra.photo.pageUrl } : null,
    birthYear: extra.birthYear ?? author.birthYear,
    deathYear: extra.deathYear ?? author.deathYear,
  };
}
