import { Logger } from '@nestjs/common';
import type { Locale } from '@verso/shared';
import { z } from 'zod';
import { buildUserAgent } from '../catalog/catalog-env.js';
import type { ExternalCacheStore } from '../catalog/external-cache.js';
import type { BookEnrichmentProvider, WorkEnrichment } from './book-enrichment-provider.js';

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
  enTitle: bindingSchema,
  esTitle: bindingSchema,
});
const workResultSchema = z.object({
  results: z.object({ bindings: z.array(workRowSchema) }),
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
});
type Facts = z.infer<typeof factsSchema>;

const cachedSummarySchema = z.object({ text: z.string(), url: z.string() });

/** Misses are cached too, so the value is wrapped: the store reads a bare null as "not cached". */
const entry = <T extends z.ZodTypeAny>(value: T) => z.object({ value: value.nullable() });

const workQuery = (
  olWorkKey: string,
): string => `SELECT ?item ?date ?genreLabel ?enTitle ?esTitle WHERE {
  ?item wdt:P648 "${olWorkKey}" .
  OPTIONAL { ?item wdt:P577 ?date }
  OPTIONAL { ?item wdt:P136 ?genre . ?genre rdfs:label ?genreLabel FILTER(LANG(?genreLabel) = "en") }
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
    return { year: facts.year, genres: facts.genres, summary };
  }

  private async loadFacts(olWorkKey: string, signal: AbortSignal): Promise<Facts | null> {
    const base = this.options.baseUrl;
    const url = base ? `${base}/sparql` : WIKIDATA_URL;
    const params = new URLSearchParams({ format: 'json', query: workQuery(olWorkKey) });
    const body = workResultSchema.parse(await this.getJson(`${url}?${params}`, signal));
    const all = body.results.bindings;
    const rows = all.filter((row) => row.item.value === all[0]?.item.value);
    if (rows.length === 0) return null;

    const years = rows.flatMap((row) => {
      const year = Number.parseInt(row.date?.value ?? '', 10);
      // Ancient dates are negative and often only a century: ours reads better.
      return year > 0 ? [year] : [];
    });
    return {
      year: years.length > 0 ? Math.min(...years) : null,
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
