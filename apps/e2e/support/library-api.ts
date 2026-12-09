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
