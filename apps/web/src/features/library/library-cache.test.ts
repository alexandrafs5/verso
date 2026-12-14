import { QueryClient } from '@tanstack/react-query';
import type { AddToLibraryResponse, WorkSummary } from '@verso/shared';
import { describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/query-keys';
import {
  applyAddedBook,
  applyChangedStatus,
  applyLoggedProgress,
  applyRemovedBook,
  refetchCatalogViews,
} from './library-cache';

const UUID = '0190f0f0-1234-7abc-8def-0123456789ab';
const WORK = '0190f0f0-1234-7abc-8def-0123456789ac';

const added: AddToLibraryResponse = {
  userBookId: UUID,
  workRef: WORK,
  status: 'READ',
  readCount: 1,
  editionRef: 'ol:OL1M',
};
const status = { userBookId: UUID, status: 'READ', readCount: 1, editionRef: 'ol:OL1M' };

const row = (ref: string): WorkSummary => ({
  ref,
  title: ref,
  authors: [],
  firstPublishYear: null,
  coverUrl: null,
  editionCount: 1,
  libraryStatus: null,
});

function seeded() {
  const client = new QueryClient();
  client.setQueryData(queryKeys.searchBooks('q'), {
    pages: [{ items: [row('ol:OL1W'), row('ol:OL2W')], moreMatches: [row('ol:OL1W')] }],
    pageParams: [undefined],
  });
  client.setQueryData(queryKeys.work('ol:OL1W'), { ref: 'ol:OL1W', libraryStatus: null });
  client.setQueryData(queryKeys.work('ol:OL2W'), { ref: 'ol:OL2W', libraryStatus: null });
  client.setQueryData(queryKeys.workEditions('ol:OL1W'), [{ ref: 'ol:OL1M' }]);
  client.setQueryData(queryKeys.author('ol:OL1A'), { works: [row('ol:OL1W')] });
  client.setQueryData(queryKeys.series('ol:Saga'), { works: [row('ol:OL1W')] });
  client.setQueryData(queryKeys.me, { id: 'u1' });
  return client;
}

describe('applyAddedBook', () => {
  it('marks every library list stale', () => {
    const client = seeded();
    const keys = [queryKeys.library(null, [], 'added'), queryKeys.library('READ', [], 'title')];
    keys.forEach((key) => client.setQueryData(key, { pages: [], pageParams: [] }));

    applyAddedBook(client, ['ol:OL1W'], added);

    for (const key of keys) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it('leaves cached user searches alone (SPEC 44)', () => {
    const client = seeded();
    const users = {
      pages: [{ items: [{ id: 'u1' }], nextCursor: null, total: 1 }],
      pageParams: [undefined],
    };
    client.setQueryData(queryKeys.searchUsers('ali'), users);

    applyAddedBook(client, ['ol:OL1W'], added);

    expect(client.getQueryData(queryKeys.searchUsers('ali'))).toEqual(users);
  });

  it('fills the status and links list rows to the saved work', () => {
    const client = seeded();

    applyAddedBook(client, ['ol:OL1W'], added);

    const patched = { ref: WORK, libraryStatus: status };
    expect(client.getQueryData(queryKeys.searchBooks('q'))).toMatchObject({
      pages: [
        {
          items: [patched, { ref: 'ol:OL2W', libraryStatus: null }],
          moreMatches: [patched],
        },
      ],
    });
    expect(client.getQueryData(queryKeys.author('ol:OL1A'))).toMatchObject({ works: [patched] });
    expect(client.getQueryData(queryKeys.series('ol:Saga'))).toMatchObject({ works: [patched] });
  });

  it('fills the work page under any ref of the book, and leaves the rest', () => {
    const client = seeded();

    // The work page asked with the local id, and it is cached under the route ref.
    applyAddedBook(client, [WORK, 'ol:OL1W'], added);

    expect(client.getQueryData(queryKeys.work('ol:OL1W'))).toEqual({
      ref: 'ol:OL1W',
      libraryStatus: status,
    });
    expect(client.getQueryData(queryKeys.work('ol:OL2W'))).toMatchObject({ libraryStatus: null });
    expect(client.getQueryData(queryKeys.workEditions('ol:OL1W'))).toEqual([{ ref: 'ol:OL1M' }]);
  });

  it('marks the catalog views stale, and nothing else', () => {
    const client = seeded();

    applyAddedBook(client, ['ol:OL1W'], added);

    const invalidated = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
    expect(invalidated(queryKeys.searchBooks('q'))).toBe(true);
    expect(invalidated(queryKeys.work('ol:OL2W'))).toBe(true);
    expect(invalidated(queryKeys.workEditions('ol:OL1W'))).toBe(false);
    expect(invalidated(queryKeys.me)).toBe(false);
  });

  it('leaves a username check for "author" or "series" alone', () => {
    const client = seeded();
    client.setQueryData(queryKeys.usernameAvailability('author'), { available: true });

    refetchCatalogViews(client);

    expect(client.getQueryState(queryKeys.usernameAvailability('author'))?.isInvalidated).toBe(
      false,
    );
  });

  it('writes the status again when a request that was already running ends', async () => {
    const client = seeded();
    const key = queryKeys.series('ol:Saga');
    let answer!: (data: { works: WorkSummary[] }) => void;
    const running = client.fetchQuery({
      queryKey: key,
      queryFn: () => new Promise<{ works: WorkSummary[] }>((resolve) => (answer = resolve)),
      staleTime: 0,
    });

    applyAddedBook(client, ['ol:OL1W'], added);
    // The old request ends with data from before the add.
    answer({ works: [row('ol:OL1W')] });
    await running;

    await vi.waitFor(() =>
      expect(client.getQueryData(key)).toMatchObject({
        works: [{ ref: WORK, libraryStatus: status }],
      }),
    );
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it('refetches the catalog views on request', () => {
    const client = seeded();

    refetchCatalogViews(client);

    expect(client.getQueryState(queryKeys.series('ol:Saga'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(queryKeys.me)?.isInvalidated).toBe(false);
  });
});

describe('applyChangedStatus', () => {
  const changed = { ...status, status: 'READING' as const, readCount: 2 };
  const other = { ...added, userBookId: WORK };
  const saved = (ref: string, libraryStatus: WorkSummary['libraryStatus'] = { ...added }) => ({
    ...row(ref),
    libraryStatus,
  });

  it('updates the book in every view, under any ref, and leaves the others', () => {
    const client = new QueryClient();
    const before = { ...status, status: 'READ' as const };
    client.setQueryData(queryKeys.searchBooks('q'), {
      pages: [
        {
          items: [saved(WORK, before), saved('ol:OL2W', other), row('ol:OL3W')],
          moreMatches: [saved('ol:OL1W', before)],
        },
      ],
      pageParams: [undefined],
    });
    client.setQueryData(queryKeys.work('ol:OL1W'), { ref: WORK, libraryStatus: before });
    client.setQueryData(queryKeys.work('ol:OL1W', 'es'), { ref: WORK, libraryStatus: before });
    client.setQueryData(queryKeys.author('ol:OL1A'), {
      works: [saved(WORK, before)],
      moreWorks: [saved('ol:OL1W', before)],
    });
    client.setQueryData(queryKeys.series('ol:Saga'), { works: [saved(WORK, before)] });

    applyChangedStatus(client, changed);

    const patched = { libraryStatus: changed };
    expect(client.getQueryData(queryKeys.searchBooks('q'))).toMatchObject({
      pages: [
        {
          items: [patched, { libraryStatus: other }, { libraryStatus: null }],
          moreMatches: [{ ref: 'ol:OL1W', ...patched }],
        },
      ],
    });
    expect(client.getQueryData(queryKeys.work('ol:OL1W'))).toEqual({ ref: WORK, ...patched });
    expect(client.getQueryData(queryKeys.work('ol:OL1W', 'es'))).toEqual({ ref: WORK, ...patched });
    expect(client.getQueryData(queryKeys.author('ol:OL1A'))).toMatchObject({
      works: [patched],
      moreWorks: [{ ref: 'ol:OL1W', ...patched }],
    });
    expect(client.getQueryData(queryKeys.series('ol:Saga'))).toMatchObject({ works: [patched] });
    expect(client.getQueryState(queryKeys.series('ol:Saga'))?.isInvalidated).toBe(true);
  });
});

describe('Home refresh (SPEC 29)', () => {
  const stale = (apply: (client: QueryClient) => void) => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.home, { libraryTotal: 1 });
    apply(client);
    return client.getQueryState(queryKeys.home)?.isInvalidated;
  };

  it('marks Home stale after a logged session, a status change and a removed book', () => {
    expect(stale((client) => applyLoggedProgress(client))).toBe(true);
    expect(stale((client) => applyChangedStatus(client, status as never))).toBe(true);
    expect(stale((client) => applyRemovedBook(client, UUID))).toBe(true);
  });
});
