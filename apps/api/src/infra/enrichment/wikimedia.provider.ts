import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Locale } from '@verso/shared';
import { z } from 'zod';
import { buildUserAgent } from '../catalog/catalog-env.js';
import type { ExternalCacheStore } from '../catalog/external-cache.js';
import {
  type AuthorEnrichment,
  type BookEnrichmentProvider,
  type EnrichedSeries,
  EnrichmentUnavailableError,
  type WorkEnrichment,
} from './book-enrichment-provider.js';

const WIKIDATA_URL = 'https://query.wikidata.org/sparql';
const wikipediaUrl = (locale: Locale): string => `https://${locale}.wikipedia.org`;
/** One budget for both calls: a waking server is announced after 3 s (ARCHITECTURE §2). */
const DEADLINE_MS = 3000;
export const ENRICHMENT_TTL_SECONDS = 30 * 24 * 60 * 60;

const bindingSchema = z.object({ value: z.string() }).optional();
const workRowSchema = z.object({
  item: z.object({ value: z.string() }),
  date: bindingSchema,
  genreLabel: bindingSchema,
  series: bindingSchema,
  seriesLabel: bindingSchema,
  ordinal: bindingSchema,
  enTitle: bindingSchema,
  esTitle: bindingSchema,
});
const workResultSchema = z.object({
  results: z.object({ bindings: z.array(workRowSchema) }),
});

const authorResultSchema = z.object({
  results: z.object({
    bindings: z.array(
      z.object({
        item: z.object({ value: z.string() }),
        birth: bindingSchema,
        death: bindingSchema,
        image: bindingSchema,
        enTitle: bindingSchema,
        esTitle: bindingSchema,
      }),
    ),
  }),
});

const authorFactsSchema = z.object({
  birthYear: z.number().nullable(),
  deathYear: z.number().nullable(),
  /** File name in Wikimedia Commons. */
  image: z.string().nullable(),
  titles: z.object({ en: z.string().nullable(), es: z.string().nullable() }),
});
type AuthorFacts = z.infer<typeof authorFactsSchema>;

const yearResultSchema = z.object({
  results: z.object({
    bindings: z.array(
      z.object({ ol: z.object({ value: z.string() }), date: z.object({ value: z.string() }) }),
    ),
  }),
});
const yearsSchema = z.array(z.tuple([z.string(), z.number()]));

/** Photos are shown at 160 px at most, twice that on dense screens. */
const PHOTO_WIDTH = 320;
const COMMONS = 'https://commons.wikimedia.org/wiki';

const commonsPhoto = (file: string): { url: string; pageUrl: string } => {
  const name = encodeURIComponent(file.replaceAll(' ', '_'));
  return {
    url: `${COMMONS}/Special:FilePath/${name}?width=${PHOTO_WIDTH}`,
    pageUrl: `${COMMONS}/File:${name}`,
  };
};

const authorQuery = (
  olAuthorKey: string,
): string => `SELECT ?item ?birth ?death ?image ?enTitle ?esTitle WHERE {
  ?item wdt:P648 "${olAuthorKey}" .
  OPTIONAL { ?item wdt:P569 ?birth }
  OPTIONAL { ?item wdt:P570 ?death }
  OPTIONAL { ?item wdt:P18 ?image }
  OPTIONAL { ?en schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle }
  OPTIONAL { ?es schema:about ?item ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?esTitle }
}`;

const yearsQuery = (olWorkKeys: readonly string[]): string => `SELECT ?ol ?date WHERE {
  VALUES ?ol { ${olWorkKeys.map((key) => `"${key}"`).join(' ')} }
  ?item wdt:P648 ?ol ; wdt:P577 ?date .
}`;

const memberResultSchema = z.object({
  results: z.object({
    bindings: z.array(
      z.object({
        item: z.object({ value: z.string() }),
        name: z.object({ value: z.string() }),
        ol: z.object({ value: z.string() }),
        ordinal: bindingSchema,
        date: bindingSchema,
      }),
    ),
  }),
});

const seriesSchema = z.object({
  name: z.string(),
  members: z.array(
    z.object({
      olWorkKeys: z.array(z.string()),
      position: z.number().nullable(),
      year: z.number().nullable(),
    }),
  ),
});

const summarySchema = z.object({
  type: z.string(),
  extract: z.string().optional(),
  content_urls: z.object({ desktop: z.object({ page: z.string().url() }) }).optional(),
});

const factsSchema = z.object({
  year: z.number().nullable(),
  genres: z.array(z.string()),
  titles: z.object({ en: z.string().nullable(), es: z.string().nullable() }),
  series: z
    .object({ id: z.string(), name: z.string(), position: z.number().nullable() })
    .nullable(),
});
type Facts = z.infer<typeof factsSchema>;

const cachedSummarySchema = z.object({ text: z.string(), url: z.string() });

/** Misses are cached too, so the value is wrapped: the store reads a bare null as "not cached". */
const entry = <T extends z.ZodTypeAny>(value: T) => z.object({ value: value.nullable() });

/** Position of a series member. "1-3" or "IV" give null. */
const toPosition = (text: string | undefined): number | null => {
  const value = text?.trim() ? Number(text) : Number.NaN;
  return Number.isFinite(value) && value >= 0 ? value : null;
};

/** Ancient dates are negative and often only a century: ours reads better. */
const toYear = (dates: (string | undefined)[]): number | null => {
  const years = dates.map((date) => Number.parseInt(date ?? '', 10)).filter((year) => year > 0);
  return years.length > 0 ? Math.min(...years) : null;
};

/** English labels, or the ones Wikidata keeps for every language. */
const inEnglish = (label: string): string =>
  `FILTER(LANG(${label}) = "en" || LANG(${label}) = "mul")`;

const seriesQuery = (seriesId: string): string => `SELECT ?item ?name ?ol ?ordinal ?date WHERE {
  wd:${seriesId} rdfs:label ?name ${inEnglish('?name')}
  ?item p:P179 ?statement . ?statement ps:P179 wd:${seriesId} . ?item wdt:P648 ?ol .
  FILTER NOT EXISTS { ?statement wikibase:rank wikibase:DeprecatedRank }
  OPTIONAL { ?statement pq:P1545 ?ordinal }
  OPTIONAL { ?item wdt:P577 ?date }
}`;

const workQuery = (
  olWorkKey: string,
): string => `SELECT ?item ?date ?genreLabel ?series ?seriesLabel ?ordinal ?enTitle ?esTitle WHERE {
  ?item wdt:P648 "${olWorkKey}" .
  OPTIONAL { ?item wdt:P577 ?date }
  OPTIONAL { ?item wdt:P136 ?genre . ?genre rdfs:label ?genreLabel FILTER(LANG(?genreLabel) = "en") }
  OPTIONAL {
    ?item p:P179 ?statement . ?statement ps:P179 ?series .
    FILTER NOT EXISTS { ?statement wikibase:rank wikibase:DeprecatedRank }
    ?series rdfs:label ?seriesLabel ${inEnglish('?seriesLabel')}
    OPTIONAL { ?statement pq:P1545 ?ordinal }
  }
  OPTIONAL { ?en schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle }
  OPTIONAL { ?es schema:about ?item ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?esTitle }
}`;

export type WikimediaProviderOptions = {
  /** Contact shown in the User-Agent. */
  contact: string;
  cache: ExternalCacheStore;
  fetchImpl?: typeof fetch;
  /** One host that stands for Wikidata and every Wikipedia. Only for tests. */
  baseUrl?: string;
  logger?: { warn(message: string): void };
};

/** Wikidata for facts and Wikipedia for summaries (ADR-011). Both are free and need no key. */
export class WikimediaProvider implements BookEnrichmentProvider {
  private readonly userAgent: string;
  private readonly logger: { warn(message: string): void };

  constructor(private readonly options: WikimediaProviderOptions) {
    this.userAgent = buildUserAgent(options.contact);
    this.logger = options.logger ?? new Logger(WikimediaProvider.name);
  }

  async findWork(olWorkKey: string, locale: Locale): Promise<WorkEnrichment | null> {
    // The key goes inside a query, so only the Open Library shape passes.
    if (!/^OL\d+W$/.test(olWorkKey)) return null;
    const signal = AbortSignal.timeout(DEADLINE_MS);
    const facts = await this.cached(`wd:work:${olWorkKey}`, factsSchema, () =>
      this.loadFacts(olWorkKey, signal),
    );
    if (!facts) return null;

    const title = facts.titles[locale];
    const summary = title
      ? await this.cached(`wp:summary:${locale}:${title}`, cachedSummarySchema, () =>
          this.loadSummary(locale, title, signal),
        )
      : null;
    return { year: facts.year, genres: facts.genres, series: facts.series, summary };
  }

  async findAuthor(olAuthorKey: string, locale: Locale): Promise<AuthorEnrichment | null> {
    if (!/^OL\d+A$/.test(olAuthorKey)) return null;
    const signal = AbortSignal.timeout(DEADLINE_MS);
    const facts = await this.cached(`wd:author:${olAuthorKey}`, authorFactsSchema, () =>
      this.loadAuthor(olAuthorKey, signal),
    );
    if (!facts) return null;

    const title = facts.titles[locale];
    const summary = title
      ? await this.cached(`wp:summary:${locale}:${title}`, cachedSummarySchema, () =>
          this.loadSummary(locale, title, signal),
        )
      : null;
    return {
      birthYear: facts.birthYear,
      deathYear: facts.deathYear,
      photo: facts.image ? commonsPhoto(facts.image) : null,
      summary,
    };
  }

  async findWorkYears(olWorkKeys: readonly string[]): Promise<Map<string, number>> {
    const keys = [...new Set(olWorkKeys.filter((key) => /^OL\d+W$/.test(key)))].sort();
    if (keys.length === 0) return new Map();
    const hash = createHash('sha256').update(keys.join(',')).digest('hex');
    const years = await this.cached(`wd:years:${hash}`, yearsSchema, async () => {
      const body = yearResultSchema.parse(
        await this.sparql(yearsQuery(keys), AbortSignal.timeout(DEADLINE_MS)),
      );
      const rows = body.results.bindings;
      return keys.flatMap((key) => {
        const year = toYear(rows.filter((row) => row.ol.value === key).map((r) => r.date.value));
        return year === null ? [] : [[key, year] as [string, number]];
      });
    });
    return new Map(years ?? []);
  }

  private async loadAuthor(olAuthorKey: string, signal: AbortSignal): Promise<AuthorFacts | null> {
    const body = authorResultSchema.parse(await this.sparql(authorQuery(olAuthorKey), signal));
    const all = body.results.bindings;
    const rows = all.filter((row) => row.item.value === all[0]?.item.value);
    if (rows.length === 0) return null;

    const image = rows.find((row) => row.image)?.image?.value;
    return {
      birthYear: toYear(rows.map((row) => row.birth?.value)),
      deathYear: toYear(rows.map((row) => row.death?.value)),
      image: image ? decodeURIComponent(image.slice(image.lastIndexOf('/') + 1)) : null,
      titles: {
        en: rows.find((row) => row.enTitle)?.enTitle?.value ?? null,
        es: rows.find((row) => row.esTitle)?.esTitle?.value ?? null,
      },
    };
  }

  async listSeries(seriesId: string): Promise<EnrichedSeries | null> {
    // The id goes inside a query, so only the Wikidata shape passes.
    if (!/^Q\d+$/.test(seriesId)) return null;
    let failed = false;
    const series = await this.cached(`wd:series:${seriesId}`, seriesSchema, async () => {
      try {
        return await this.loadSeries(seriesId);
      } catch (error) {
        failed = true;
        throw error;
      }
    });
    if (failed) throw new EnrichmentUnavailableError('Wikidata series request failed');
    return series;
  }

  private async loadSeries(seriesId: string): Promise<EnrichedSeries | null> {
    const body = memberResultSchema.parse(
      await this.sparql(seriesQuery(seriesId), AbortSignal.timeout(DEADLINE_MS)),
    );
    // One row per identifier, number and date of a book: group them by item key.
    const rows = body.results.bindings.filter((row) => /^OL\d+W$/.test(row.ol.value));
    const first = rows[0];
    if (!first) return null;
    const items = [...new Set(rows.map((row) => row.item.value))];
    return {
      name: first.name.value,
      members: items.map((item) => {
        const own = rows.filter((row) => row.item.value === item);
        return {
          olWorkKeys: [...new Set(own.map((row) => row.ol.value))].sort(),
          position:
            own.map((row) => toPosition(row.ordinal?.value)).find((n) => n !== null) ?? null,
          year: toYear(own.map((row) => row.date?.value)),
        };
      }),
    };
  }

  private sparql(query: string, signal: AbortSignal): Promise<unknown> {
    const base = this.options.baseUrl;
    const url = base ? `${base}/sparql` : WIKIDATA_URL;
    return this.getJson(`${url}?${new URLSearchParams({ format: 'json', query })}`, signal);
  }

  private async loadFacts(olWorkKey: string, signal: AbortSignal): Promise<Facts | null> {
    const body = workResultSchema.parse(await this.sparql(workQuery(olWorkKey), signal));
    const all = body.results.bindings;
    const rows = all.filter((row) => row.item.value === all[0]?.item.value);
    if (rows.length === 0) return null;

    // A numbered series first; then by id, so the choice never changes between reads.
    const series = rows
      .flatMap((row) =>
        row.series && row.seriesLabel
          ? [
              {
                id: row.series.value.slice(row.series.value.lastIndexOf('/') + 1),
                name: row.seriesLabel.value,
                position: toPosition(row.ordinal?.value),
              },
            ]
          : [],
      )
      .sort(
        (a, b) =>
          Number(a.position === null) - Number(b.position === null) || a.id.localeCompare(b.id),
      )[0];
    return {
      year: toYear(rows.map((row) => row.date?.value)),
      series: series ?? null,
      genres: [...new Set(rows.flatMap((row) => row.genreLabel?.value ?? []))],
      titles: {
        en: rows.find((row) => row.enTitle)?.enTitle?.value ?? null,
        es: rows.find((row) => row.esTitle)?.esTitle?.value ?? null,
      },
    };
  }

  private async loadSummary(
    locale: Locale,
    title: string,
    signal: AbortSignal,
  ): Promise<z.infer<typeof cachedSummarySchema> | null> {
    const base = this.options.baseUrl;
    const host = base ? `${base}/${locale}` : wikipediaUrl(locale);
    const path = encodeURIComponent(title.replaceAll(' ', '_'));
    const body = await this.getJson(`${host}/api/rest_v1/page/summary/${path}`, signal);
    if (body === null) return null;
    const page = summarySchema.parse(body);
    const text = page.extract?.trim();
    const url = page.content_urls?.desktop.page;
    return page.type === 'standard' && text && url ? { text, url } : null;
  }

  /** Null for a 404. Any other failure throws, so it is not cached. */
  private async getJson(url: string, signal: AbortSignal): Promise<unknown> {
    const response = await (this.options.fetchImpl ?? fetch)(url, {
      headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
      signal,
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Wikimedia responded with ${response.status}`);
    return (await response.json()) as unknown;
  }

  /** Reads through the cache and never fails: a source that cannot answer gives null. */
  private async cached<T extends z.ZodTypeAny>(
    key: string,
    schema: T,
    load: () => Promise<z.infer<T> | null>,
  ): Promise<z.infer<T> | null> {
    try {
      const hit = entry(schema).safeParse(await this.options.cache.get(key));
      if (hit.success) return (hit.data as { value: z.infer<T> | null }).value;
    } catch (error) {
      this.logger.warn(`ExternalCache read failed for ${key}: ${describe(error)}`);
    }

    let value: z.infer<T> | null;
    try {
      value = await load();
    } catch (error) {
      this.logger.warn(`Wikimedia request failed for ${key}: ${describe(error)}`);
      return null;
    }

    try {
      await this.options.cache.set(key, { value }, ENRICHMENT_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(`ExternalCache write failed for ${key}: ${describe(error)}`);
    }
    return value;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
