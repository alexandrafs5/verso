import type { APIRequestContext } from '@playwright/test';
import { type Json, mutate } from './http';

export type Status = 'READING' | 'READ' | 'WANT_TO_READ' | 'ABANDONED';

/** Fake-catalog works (see fake-open-library.mjs). */
export const WORKS = {
  pedro: { ref: 'ol:OL1731119W', title: 'Pedro Páramo', id: 'OL1731119W' },
  pride: { ref: 'ol:OL9000001W', title: 'Pride and Prejudice', id: 'OL9000001W' },
  frankenstein: { ref: 'ol:OL9000002W', title: 'Frankenstein', id: 'OL9000002W' },
  dracula: { ref: 'ol:OL9000003W', title: 'Dracula', id: 'OL9000003W' },
  moby: { ref: 'ol:OL9000004W', title: 'Moby-Dick', id: 'OL9000004W' },
  emma: { ref: 'ol:OL9000005W', title: 'Emma', id: 'OL9000005W' },
  /** Thirty editions. */
  middlemarch: { ref: 'ol:OL9000006W', title: 'Middlemarch', id: 'OL9000006W' },
} as const;

/** Adds a book to the signed-in user's library and returns the UserBook id. */
export async function addBook(
  request: APIRequestContext,
  work: { ref: string },
  status: Status,
  extra: Json = {},
): Promise<string> {
  const body = await mutate(request, 'POST', '/api/v1/library', {
    workRef: work.ref,
    status,
    ...extra,
  });
  return body['userBookId'] as string;
}

export async function createTag(
  request: APIRequestContext,
  name: string,
  color = 'WINE',
): Promise<string> {
  const body = await mutate(request, 'POST', '/api/v1/tags', { name, color });
  return body['id'] as string;
}

export async function setBookTags(
  request: APIRequestContext,
  userBookId: string,
  tagIds: string[],
): Promise<void> {
  await mutate(request, 'PUT', `/api/v1/library/${userBookId}/tags`, { tagIds });
}

export async function archiveBook(request: APIRequestContext, userBookId: string): Promise<void> {
  await mutate(request, 'POST', `/api/v1/library/${userBookId}/archive`);
}

/** Fake-catalog editions with known page counts (see fake-open-library.mjs). */
export const EDITIONS = {
  /** Frankenstein: 280 pages. */
  frankenstein280: 'ol:OL9200001M',
  /** Frankenstein: 166 pages. */
  frankenstein166: 'ol:OL9200002M',
  /** Pride and Prejudice: 480 pages. */
  pride480: 'ol:OL9100001M',
  /** Pride and Prejudice: ebook without a page count. */
  prideNoPages: 'ol:OL9100002M',
} as const;

/** Logs a session on a book of the signed-in user and returns the parsed answer. */
export async function logSession(
  request: APIRequestContext,
  userBookId: string,
  body: Json,
): Promise<Json> {
  return mutate(request, 'POST', `/api/v1/library/${userBookId}/sessions`, body);
}

/** The progress the library list reports for a book of the signed-in user. */
export async function libraryProgress(
  request: APIRequestContext,
  userBookId: string,
): Promise<Json | null> {
  const res = await request.get('/api/v1/library?limit=60');
  const body = (await res.json()) as { items: { userBookId: string; progress: Json | null }[] };
  return body.items.find((item) => item.userBookId === userBookId)?.progress ?? null;
}

/** The book detail (S8) of a book of the signed-in user. */
export async function bookDetail(request: APIRequestContext, userBookId: string): Promise<Json> {
  const res = await request.get(`/api/v1/library/${userBookId}`);
  if (!res.ok()) throw new Error(`GET book ${userBookId} failed: ${res.status()}`);
  return (await res.json()) as Json;
}

/** The readings of a book of the signed-in user, highest number first. */
export async function bookReadings(
  request: APIRequestContext,
  userBookId: string,
): Promise<
  {
    id: string;
    number: number;
    state: string;
    startedOn: string | null;
    finishedOn: string | null;
  }[]
> {
  const res = await request.get(`/api/v1/library/${userBookId}/readings`);
  return ((await res.json()) as { items: never[] }).items;
}

/** Sets the yearly goal of the signed-in user. */
export async function setYearlyGoal(
  request: APIRequestContext,
  year: number,
  targetBooks: number,
): Promise<void> {
  await mutate(request, 'PUT', `/api/v1/me/goals/${year}`, { targetBooks });
}

/** A lifecycle action (`finish`, `reread`, `abandon`, ...) on a book of the signed-in user. */
export async function lifecycle(
  request: APIRequestContext,
  userBookId: string,
  action: 'finish' | 'reread' | 'abandon' | 'resume' | 'start-over',
): Promise<void> {
  await mutate(request, 'POST', `/api/v1/library/${userBookId}/${action}`);
}

/** The Home payload (S1) of the signed-in user. */
export async function homePayload(request: APIRequestContext): Promise<Json> {
  const res = await request.get('/api/v1/home');
  if (!res.ok()) throw new Error(`GET home failed: ${res.status()}`);
  return (await res.json()) as Json;
}

/** Creates a highlight or a bookmark and returns its id. */
export async function addAnnotation(
  request: APIRequestContext,
  userBookId: string,
  body: Json,
): Promise<string> {
  const saved = await mutate(request, 'POST', `/api/v1/library/${userBookId}/annotations`, body);
  return saved['id'] as string;
}

/** Adds a note under an annotation and returns the note id. */
export async function addNote(
  request: APIRequestContext,
  annotationId: string,
  body: string,
): Promise<string> {
  const saved = await mutate(request, 'POST', `/api/v1/annotations/${annotationId}/notes`, {
    body,
  });
  return (saved['notes'] as { id: string }[]).at(-1)?.id as string;
}

export async function putReview(
  request: APIRequestContext,
  userBookId: string,
  body: Json,
): Promise<void> {
  await mutate(request, 'PUT', `/api/v1/library/${userBookId}/review`, body);
}

/** Adds a read book with a rating and a PUBLIC review; returns the UserBook id (SPEC 45). */
export async function publishReview(
  request: APIRequestContext,
  work: { ref: string },
  review: { body: string; spoilers?: boolean; rating?: number },
): Promise<string> {
  const book = await addBook(request, work, 'READ');
  if (review.rating !== undefined) {
    await mutate(request, 'PATCH', `/api/v1/library/${book}`, { rating: review.rating });
  }
  await putReview(request, book, {
    body: review.body,
    visibility: 'PUBLIC',
    containsSpoilers: review.spoilers ?? false,
  });
  return book;
}

/** The stats of the signed-in user. `query` starts with `?`, or is empty for all time. */
export async function stats(request: APIRequestContext, query = ''): Promise<Json> {
  const res = await request.get(`/api/v1/me/stats${query}`);
  if (!res.ok()) throw new Error(`GET stats failed: ${res.status()}`);
  return (await res.json()) as Json;
}

/** The reading calendar of the signed-in user for one year. */
export async function readingCalendar(request: APIRequestContext, year: number): Promise<Json> {
  const res = await request.get(`/api/v1/me/stats/calendar?year=${year}`);
  if (!res.ok()) throw new Error(`GET calendar failed: ${res.status()}`);
  return (await res.json()) as Json;
}

/** Hides or shows a book on the signed-in user's own profile. */
export async function hideBook(
  request: APIRequestContext,
  userBookId: string,
  hidden = true,
): Promise<void> {
  await mutate(request, 'PATCH', `/api/v1/library/${userBookId}`, { hiddenFromProfile: hidden });
}

/** Creates a private manual book (SPEC 50) for the signed-in user and returns its refs. */
export async function createManualBook(
  request: APIRequestContext,
  body: { title: string; authors?: string[] } & Json,
): Promise<{ workRef: string; editionRef: string }> {
  const created = await mutate(request, 'POST', '/api/v1/books/manual', {
    authors: ['E2E Author'],
    ...body,
  });
  return { workRef: created['workRef'] as string, editionRef: created['editionRef'] as string };
}
