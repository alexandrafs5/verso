// Fake Open Library for e2e. Serves a small deterministic catalog over HTTP so no test ever
// touches the real service. Pedro Paramo comes from the recorded API fixtures; the other books
// are synthetic public-domain titles. Started by playwright.config.ts on OL_PORT.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const port = Number(process.env.OL_PORT ?? 4199);
const fixture = (name) =>
  JSON.parse(
    readFileSync(new URL(`../../api/src/infra/catalog/fixtures/${name}`, import.meta.url), 'utf8'),
  );

const pedroSearch = fixture('search-pedro-paramo.json');
const pedroWork = fixture('work-OL1731119W.json');
const pedroEditions = fixture('editions-OL1731119W.json');
const rulfo = fixture('author-OL199285A.json');
const pedroIsbn = fixture('isbn-9788475060927.json');

/** An ISBN-13 from its first 12 digits, with the check digit appended. */
function isbn13(first12) {
  const sum = [...first12].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return first12 + String((10 - (sum % 10)) % 10);
}

/** Synthetic books. `pages: null` produces an edition without a page count (percent-only). */
const BOOKS = [
  {
    work: 'OL9000001W',
    author: 'OL9000001A',
    title: 'Pride and Prejudice',
    authorName: 'Jane Austen',
    year: 1813,
    subjects: ['Fiction', 'Romance', 'Classic literature', 'series:Jane Austen Novels'],
    editions: [
      { id: 'OL9100001M', isbn: '9780141439518', pages: 480, lang: 'eng', format: 'paperback' },
      { id: 'OL9100002M', isbn: '9780141040349', pages: null, lang: 'eng', format: 'ebook' },
    ],
  },
  {
    work: 'OL9000005W',
    author: 'OL9000001A',
    title: 'Emma',
    authorName: 'Jane Austen',
    year: 1815,
    subjects: ['Fiction', 'Romance', 'series:Jane Austen Novels'],
    editions: [
      { id: 'OL9500001M', isbn: '9780141439587', pages: 474, lang: 'eng', format: 'paperback' },
      { id: 'OL9500002M', isbn: '9780199535521', pages: 480, lang: 'eng', format: 'hardcover' },
    ],
  },
  {
    work: 'OL9000002W',
    author: 'OL9000002A',
    title: 'Frankenstein',
    authorName: 'Mary Shelley',
    year: 1818,
    subjects: ['Fiction', 'Horror', 'Science fiction'],
    editions: [
      { id: 'OL9200001M', isbn: '9780141439471', pages: 280, lang: 'eng', format: 'paperback' },
      { id: 'OL9200002M', isbn: '9780486282114', pages: 166, lang: 'eng', format: 'paperback' },
    ],
  },
  {
    work: 'OL9000003W',
    author: 'OL9000003A',
    title: 'Dracula',
    authorName: 'Bram Stoker',
    year: 1897,
    subjects: ['Fiction', 'Horror'],
    editions: [
      { id: 'OL9300001M', isbn: '9780141439846', pages: 418, lang: 'eng', format: 'paperback' },
    ],
  },
  {
    work: 'OL9000004W',
    author: 'OL9000004A',
    title: 'Moby-Dick',
    authorName: 'Herman Melville',
    year: 1851,
    subjects: ['Fiction', 'Adventure'],
    editions: [
      { id: 'OL9400001M', isbn: '9780142437247', pages: 720, lang: 'eng', format: 'paperback' },
    ],
  },
  {
    work: 'OL9000006W',
    author: 'OL9000006A',
    title: 'Middlemarch',
    authorName: 'George Eliot',
    year: 1871,
    subjects: ['Fiction', 'Classic literature'],
    // Many editions, to check that the edition dialog scrolls its list and keeps Confirm in view.
    editions: Array.from({ length: 30 }, (_, i) => ({
      id: `OL96${String(i + 1).padStart(5, '0')}M`,
      isbn: isbn13(`97800000${String(i).padStart(4, '0')}`),
      pages: 300 + i,
      lang: ['eng', 'spa', 'fre'][i % 3],
      format: i % 2 === 0 ? 'paperback' : 'hardcover',
    })),
  },
];

// Noisy results around one book (SPEC 62): a duplicate without its article, a non-book and a
// collection.
BOOKS.push({
  work: 'OL9000007W',
  author: 'OL9000007A',
  title: 'The Lighthouse Keeper',
  authorName: 'Nora Quill',
  year: 1931,
  subjects: ['Fiction'],
  editions: [
    {
      id: 'OL9700001M',
      isbn: isbn13('978000010001'),
      pages: 210,
      lang: 'eng',
      format: 'paperback',
    },
    {
      id: 'OL9700002M',
      isbn: isbn13('978000010002'),
      pages: 220,
      lang: 'eng',
      format: 'hardcover',
    },
  ],
});

const noiseDoc = (work, title, authorName = 'Nora Quill', author = 'OL9000007A') => ({
  key: `/works/${work}`,
  title,
  author_name: [authorName],
  author_key: [author],
  first_publish_year: 1990,
  edition_count: 1,
  language: ['eng'],
});

const searchDocs = [
  noiseDoc('OL9000008W', 'Lighthouse Keeper', 'N. Quill', 'OL9000008A'),
  noiseDoc('OL9000009W', 'The Lighthouse Keeper Coloring Book'),
  noiseDoc('OL9000010W', 'The Lighthouse Keeper Box Set'),
  ...pedroSearch.docs,
  ...BOOKS.map((b) => ({
    key: `/works/${b.work}`,
    title: b.title,
    author_name: [b.authorName],
    author_key: [b.author],
    first_publish_year: b.year,
    edition_count: b.editions.length,
    language: ['eng'],
  })),
];

const works = new Map([[pedroWork.key.replace('/works/', ''), pedroWork]]);
const editions = new Map([['OL1731119W', pedroEditions.entries]]);
const authors = new Map([['OL199285A', rulfo]]);
const isbns = new Map([['9788475060927', pedroIsbn]]);

for (const b of BOOKS) {
  works.set(b.work, {
    key: `/works/${b.work}`,
    title: b.title,
    first_publish_date: String(b.year),
    authors: [{ author: { key: `/authors/${b.author}` } }],
    subjects: b.subjects,
    description: `${b.title} by ${b.authorName}. Synthetic description for end to end tests.`,
  });
  const list = b.editions.map((e) => ({
    key: `/books/${e.id}`,
    works: [{ key: `/works/${b.work}` }],
    title: b.title,
    publishers: ['E2E Press'],
    publish_date: String(b.year + 100),
    isbn_13: [e.isbn],
    languages: [{ key: `/languages/${e.lang}` }],
    ...(e.pages ? { number_of_pages: e.pages } : {}),
    physical_format: e.format,
  }));
  editions.set(b.work, list);
  authors.set(b.author, {
    key: `/authors/${b.author}`,
    name: b.authorName,
    bio: `${b.authorName} is a fictional entry used by the end to end tests.`,
  });
  for (const e of list) isbns.set(e.isbn_13[0], e);
}

const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function matches(doc, q) {
  const needle = fold(q);
  return (
    fold(doc.title).includes(needle) ||
    (doc.author_name ?? []).some((n) => fold(n).includes(needle))
  );
}

/** Every word of a multi-word query is in the title or the authors, in any order (the real search does this). */
function matchesWords(doc, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  const haystack = fold([doc.title, ...(doc.author_name ?? [])].join(' '));
  return words.length > 1 && words.every((word) => haystack.includes(word));
}

/** The word search only answers when the plain search finds nothing, so other tests keep their results. */
function wordsFallback(direct, q) {
  return direct.length > 0 ? direct : searchDocs.filter((d) => matchesWords(d, q));
}

/** Fake Wikidata and Wikipedia (SPEC 63). Only Dracula has a match. */
const SERIES = {
  Q900001: { name: 'Lantern Cycle', members: { OL9000007W: 1, OL9000006W: 2 } },
};
const WIKIDATA = {
  OL9000007W: { series: 'Q900001', ordinal: 1 },
  OL9000006W: { series: 'Q900001', ordinal: 2 },
  OL9000003W: {
    year: 1896,
    titles: { en: 'Dracula', es: 'Drácula' },
  },
};
const SUMMARIES = {
  'en/Nora_Quill': 'Nora Quill kept a lighthouse and wrote about it.',
  'es/Nora_Quill': 'Nora Quill cuidó un faro y escribió sobre él.',
  'en/Dracula': 'A Gothic novel about a vampire, as Wikipedia tells it.',
  'es/Drácula': 'Novela gótica sobre un vampiro, según Wikipedia.',
};

function wikimedia(pathname, searchParams) {
  if (pathname === '/wikimedia/sparql') {
    const query = searchParams.get('query') ?? '';
    const members = query.match(/ps:P179 wd:(Q\d+)/)?.[1];
    if (members) {
      const series = SERIES[members];
      const bindings = Object.entries(series?.members ?? {}).map(([ol, ordinal]) => ({
        item: { value: `http://www.wikidata.org/entity/${ol}` },
        name: { value: series.name },
        ol: { value: ol },
        ordinal: { value: String(ordinal) },
      }));
      return { results: { bindings } };
    }
    if (query.includes('VALUES ?ol')) return { results: { bindings: [] } };
    const key = query.match(/wdt:P648 "(OL\w+)"/)?.[1];
    if (key === 'OL9000007A') {
      const author = {
        item: { value: `http://www.wikidata.org/entity/${key}` },
        birth: { value: '1901-01-01T00:00:00Z' },
        death: { value: '1975-01-01T00:00:00Z' },
        image: { value: 'http://commons.wikimedia.org/wiki/Special:FilePath/Nora%20Quill.jpg' },
        enTitle: { value: 'Nora_Quill' },
        esTitle: { value: 'Nora_Quill' },
      };
      return { results: { bindings: [author] } };
    }
    const work = WIKIDATA[key];
    const binding = work && {
      item: { value: `http://www.wikidata.org/entity/${key}` },
      ...(work.year ? { date: { value: `${work.year}-01-01T00:00:00Z` } } : {}),
      ...(work.titles
        ? { enTitle: { value: work.titles.en }, esTitle: { value: work.titles.es } }
        : {}),
      ...(work.series
        ? {
            series: { value: `http://www.wikidata.org/entity/${work.series}` },
            seriesLabel: { value: SERIES[work.series].name },
            ordinal: { value: String(work.ordinal) },
          }
        : {}),
    };
    return { results: { bindings: binding ? [binding] : [] } };
  }
  const m = pathname.match(/^\/wikimedia\/(en|es)\/api\/rest_v1\/page\/summary\/(.+)$/);
  if (!m) return null;
  const extract = SUMMARIES[`${m[1]}/${decodeURIComponent(m[2])}`];
  return extract
    ? {
        type: 'standard',
        extract,
        content_urls: { desktop: { page: `https://${m[1]}.wikipedia.org/wiki/${m[2]}` } },
      }
    : null;
}

function route(url) {
  const { pathname, searchParams } = url;
  if (pathname.startsWith('/wikimedia/')) return wikimedia(pathname, searchParams);
  if (pathname === '/search.json') {
    const q = (searchParams.get('q') ?? '').trim().replace(/"/g, '');
    const byAuthor = q.match(/^author_key:(OL\w+A)$/);
    if (byAuthor) {
      const own = searchDocs.filter((d) => (d.author_key ?? []).includes(byAuthor[1]));
      return { numFound: own.length, start: 0, docs: own };
    }
    const byKey = q.match(/^key:\((.+)\)$/);
    if (byKey) {
      const keys = new Set(byKey[1].split(' OR '));
      const found = searchDocs.filter((d) => keys.has(d.key));
      return { numFound: found.length, start: 0, docs: found };
    }
    const series = q.match(/^(?:subject:)?"?series:\s*"?([^"]+)"?$/i);
    const seriesKeys = series
      ? new Set(
          BOOKS.filter((b) =>
            b.subjects.some((x) => x.toLowerCase() === `series:${series[1].toLowerCase()}`),
          ).map((b) => `/works/${b.work}`),
        )
      : null;
    const docs = seriesKeys
      ? searchDocs.filter((d) => seriesKeys.has(d.key))
      : q.startsWith('subject:') || q.startsWith('series:') || q.startsWith('title:')
        ? []
        : wordsFallback(
            searchDocs.filter((d) => matches(d, q)),
            q,
          );
    return { numFound: docs.length, start: 0, docs };
  }
  let m;
  if ((m = pathname.match(/^\/works\/(OL\w+W)\.json$/))) return works.get(m[1]) ?? null;
  if ((m = pathname.match(/^\/works\/(OL\w+W)\/editions\.json$/))) {
    const entries = editions.get(m[1]);
    return entries ? { size: entries.length, entries } : null;
  }
  if ((m = pathname.match(/^\/authors\/(OL\w+A)\.json$/))) return authors.get(m[1]) ?? null;
  if ((m = pathname.match(/^\/isbn\/(\d+)\.json$/))) return isbns.get(m[1]) ?? null;
  return null;
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);
  if (url.pathname === '/health') {
    res.writeHead(200).end('ok');
    return;
  }
  const body = route(url);
  if (body === null) {
    res.writeHead(404, { 'content-type': 'application/json' }).end('{}');
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}).listen(port, () => console.log(`fake open library on :${port}`));
