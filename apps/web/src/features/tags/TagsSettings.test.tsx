import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import type { Tag } from '@verso/shared';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bodyOf, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { TagsSettings } from './TagsSettings';

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const t = messages.en.tagsPage;
const id = (n: number) => `0190f0f0-1234-7abc-8def-${String(n).padStart(12, '0')}`;

const tag = (n: number, change: Partial<Tag> = {}): Tag => ({
  id: id(n),
  name: `Tag ${n}`,
  color: 'WINE',
  bookCount: 0,
  ...change,
});

type Routes = Parameters<typeof mockApi>[0];

/** The page over an in-memory list that the routes of a test may change. */
function open(initial: Tag[] = [], routes: (store: { tags: Tag[] }) => Routes = () => ({})) {
  const store = { tags: initial };
  const fetchMock = mockApi({
    'GET /api/v1/tags': () => json({ items: store.tags }),
    ...routes(store),
  });
  renderWithProviders(<TagsSettings />);
  const sent = (method: string) =>
    fetchMock.mock.calls.filter(([, init]) => init?.method === method);
  return { store, sent };
}

const nameField = () => screen.getByRole('textbox', { name: t.newLabel });

beforeEach(() => {
  toasts.success.mockReset();
  toasts.error.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('TagsSettings: list and create', () => {
  it('announces the load and shows no list yet', () => {
    mockApi({ 'GET /api/v1/tags': () => new Promise<Response>(() => {}) });
    renderWithProviders(<TagsSettings />);

    expect(screen.getByRole('status')).toHaveTextContent(t.loading);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('keeps showing a translated rule while the name is typed again', async () => {
    open();
    await screen.findByRole('heading', { name: t.emptyHeading });

    await userEvent.type(nameField(), '{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.nameRequired);
    await userEvent.type(nameField(), 'a'.repeat(31));

    expect(screen.getByRole('alert')).toHaveTextContent('Use at most 30 characters');
  });

  it('keeps the focus in the field after the 50th tag', async () => {
    open(
      Array.from({ length: 49 }, (_, index) => tag(index + 1)),
      (store) => ({
        'POST /api/v1/tags': (init) => {
          const created = tag(50, bodyOf(init) as Pick<Tag, 'name' | 'color'>);
          store.tags = [...store.tags, created];
          return json(created, 201);
        },
      }),
    );
    await screen.findByDisplayValue('Tag 1');

    await userEvent.type(nameField(), 'Last{Enter}');

    expect(await screen.findByText('You have the maximum of 50 tags')).toBeVisible();
    expect(nameField()).toHaveFocus();
  });

  it.each([
    [409, 'TAG_LIMIT_REACHED', 'You have the maximum of 50 tags'],
    [429, 'RATE_LIMITED', messages.en.common.rateLimited],
    [500, 'INTERNAL_ERROR', t.errors.save],
  ])('says why a create failed with %i %s', async (status, code, message) => {
    open([], () => ({ 'POST /api/v1/tags': () => problem(status, code) }));
    await screen.findByRole('heading', { name: t.emptyHeading });

    await userEvent.type(nameField(), 'Poetry{Enter}');

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(message));
    expect(nameField()).toHaveValue('Poetry');
  });

  it('shows each tag with its book count', async () => {
    open([tag(1, { bookCount: 1 }), tag(2, { bookCount: 3 })]);

    const list = await screen.findByRole('list', { name: t.listLabel });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('1 book');
    expect(rows[1]).toHaveTextContent('3 books');
  });

  it('shows the empty state with the create field', async () => {
    open();

    expect(await screen.findByRole('heading', { name: t.emptyHeading })).toBeVisible();
    expect(nameField()).toBeEnabled();
    expect(screen.queryByRole('list', { name: t.listLabel })).not.toBeInTheDocument();
  });

  it('retries after a failed load', async () => {
    let calls = 0;
    mockApi({
      'GET /api/v1/tags': () =>
        calls++ === 0 ? problem(500, 'INTERNAL_ERROR') : json({ items: [tag(1)] }),
    });
    renderWithProviders(<TagsSettings />);

    await userEvent.click(await screen.findByRole('button', { name: messages.en.common.retry }));

    expect(await screen.findByDisplayValue('Tag 1')).toBeVisible();
  });

  it('creates with Enter, takes the least used color and keeps the focus', async () => {
    const { sent } = open([tag(1)], (store) => ({
      'POST /api/v1/tags': (init) => {
        const body = bodyOf(init) as Pick<Tag, 'name' | 'color'>;
        const created = tag(2, body);
        store.tags = [...store.tags, created];
        return json(created, 201);
      },
    }));
    await screen.findByDisplayValue('Tag 1');

    await userEvent.type(nameField(), '  Latin   America {Enter}');

    expect(await screen.findByDisplayValue('Latin America')).toBeVisible();
    expect(bodyOf(sent('POST')[0]?.[1])).toEqual({ name: 'Latin America', color: 'TOBACCO' });
    await waitFor(() => expect(nameField()).toHaveValue(''));
    expect(nameField()).toHaveFocus();
    expect(toasts.success).toHaveBeenCalledWith(t.created);
  });

  it.each([
    ['   ', t.errors.nameRequired],
    ['a'.repeat(31), 'Use at most 30 characters'],
  ])('sends nothing for the name %j', async (name, message) => {
    const { sent } = open();
    await screen.findByRole('heading', { name: t.emptyHeading });

    await userEvent.type(nameField(), `${name}{Enter}`);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(nameField()).toHaveValue(name);
    expect(sent('POST')).toHaveLength(0);
  });

  it('says that a name is taken and keeps the typed text', async () => {
    open([], () => ({ 'POST /api/v1/tags': () => problem(409, 'TAG_NAME_TAKEN') }));
    await screen.findByRole('heading', { name: t.emptyHeading });

    await userEvent.type(nameField(), 'Poetry{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.nameTaken);
    expect(nameField()).toHaveValue('Poetry');
    expect(nameField()).toBeInvalid();
  });

  it('returns the focus to the field after a click on the button', async () => {
    open([], (store) => ({
      'POST /api/v1/tags': (init) => {
        const created = tag(1, bodyOf(init) as Pick<Tag, 'name' | 'color'>);
        store.tags = [created];
        return json(created, 201);
      },
    }));
    await screen.findByRole('heading', { name: t.emptyHeading });

    await userEvent.type(nameField(), 'Mouse');
    await userEvent.click(screen.getByRole('button', { name: t.create }));

    expect(await screen.findByDisplayValue('Mouse')).toBeVisible();
    await waitFor(() => expect(nameField()).toHaveFocus());
  });

  it('stops creating at 50 tags and says why', async () => {
    open(Array.from({ length: 50 }, (_, index) => tag(index + 1)));

    expect(await screen.findByText('You have the maximum of 50 tags')).toBeVisible();
    expect(nameField()).toHaveAttribute('aria-disabled', 'true');
    expect(nameField()).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: t.create })).toHaveAttribute('aria-disabled', 'true');
  });
});

const rowName = (name: string) =>
  screen.getByRole('textbox', { name: t.nameLabel.replace('{name}', name) });

/** Answers a PATCH by changing the stored tag. */
const patching = (store: { tags: Tag[] }): Routes => ({
  'PATCH /api/v1/tags/*': (init, url) => {
    const change = bodyOf(init) as Partial<Tag>;
    store.tags = store.tags.map((item) => (url.endsWith(item.id) ? { ...item, ...change } : item));
    return json(store.tags.find((item) => url.endsWith(item.id)));
  },
});

describe('TagsSettings: rename and recolor', () => {
  it.each([
    ['Enter', () => userEvent.keyboard('{Enter}')],
    ['blur', () => userEvent.tab()],
  ])('saves a new name on %s, once', async (_, finish) => {
    const { sent } = open([tag(1)], patching);
    await screen.findByDisplayValue('Tag 1');

    await userEvent.clear(rowName('Tag 1'));
    await userEvent.type(rowName('Tag 1'), 'Poetry');
    await finish();

    await waitFor(() => expect(rowName('Poetry')).toHaveValue('Poetry'));
    expect(sent('PATCH')).toHaveLength(1);
    expect(bodyOf(sent('PATCH')[0]?.[1])).toEqual({ name: 'Poetry' });
  });

  it('restores the name on Escape and sends nothing for an unchanged one', async () => {
    const { sent } = open([tag(1)], patching);
    await screen.findByDisplayValue('Tag 1');

    await userEvent.type(rowName('Tag 1'), ' more{Escape}');
    expect(rowName('Tag 1')).toHaveValue('Tag 1');
    await userEvent.type(rowName('Tag 1'), '  {Enter}');
    await userEvent.tab();

    expect(rowName('Tag 1')).toHaveValue('Tag 1');
    expect(sent('PATCH')).toHaveLength(0);
  });

  it('keeps the typed text and says why a name is not saved', async () => {
    open([tag(1)], () => ({
      'PATCH /api/v1/tags/*': () => problem(409, 'TAG_NAME_TAKEN'),
    }));
    await screen.findByDisplayValue('Tag 1');

    await userEvent.clear(rowName('Tag 1'));
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(t.errors.nameRequired);
    await userEvent.type(rowName('Tag 1'), 'Poetry{Enter}');

    expect(await screen.findByText(t.errors.nameTaken)).toBeVisible();
    expect(rowName('Tag 1')).toHaveValue('Poetry');
  });

  it('recolors with the keyboard and returns the focus to the color button', async () => {
    const { sent } = open([tag(1)], patching);
    await screen.findByDisplayValue('Tag 1');
    const button = screen.getByRole('button', { name: 'Change color of Tag 1' });

    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('radio', { name: t.colors.WINE })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(sent('PATCH')).toHaveLength(0);
    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(sent('PATCH')).toHaveLength(1));
    expect(bodyOf(sent('PATCH')[0]?.[1])).toEqual({ color: 'TOBACCO' });
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('closes the colors on Escape', async () => {
    const { sent } = open([tag(1)], patching);
    await screen.findByDisplayValue('Tag 1');

    await userEvent.click(screen.getByRole('button', { name: 'Change color of Tag 1' }));
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(sent('PATCH')).toHaveLength(0);
  });

  it('reloads the list when the tag is gone', async () => {
    open([tag(1)], (store) => ({
      'PATCH /api/v1/tags/*': () => {
        store.tags = [];
        return problem(404, 'NOT_FOUND');
      },
    }));
    await screen.findByDisplayValue('Tag 1');

    await userEvent.type(rowName('Tag 1'), 'x{Enter}');

    expect(await screen.findByRole('heading', { name: t.emptyHeading })).toBeVisible();
    expect(toasts.error).toHaveBeenCalledWith(t.gone);
    await waitFor(() => expect(nameField()).toHaveFocus());
  });

  it.each([
    [429, 'RATE_LIMITED', messages.en.common.rateLimited],
    [500, 'INTERNAL_ERROR', t.errors.save],
  ])(
    'says why a rename failed with %i %s, and a blur does not resend it',
    async (status, code, message) => {
      const { sent } = open([tag(1)], () => ({
        'PATCH /api/v1/tags/*': () => problem(status, code),
      }));
      await screen.findByDisplayValue('Tag 1');

      await userEvent.type(rowName('Tag 1'), 'x{Enter}');
      await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(message));
      await userEvent.tab();

      expect(sent('PATCH')).toHaveLength(1);
    },
  );

  it('sends a failed name again once it has been typed again', async () => {
    const { sent } = open([tag(1)], () => ({
      'PATCH /api/v1/tags/*': () => problem(409, 'TAG_NAME_TAKEN'),
    }));
    await screen.findByDisplayValue('Tag 1');

    await userEvent.type(rowName('Tag 1'), 'x{Enter}');
    expect(await screen.findByText(t.errors.nameTaken)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.type(rowName('Tag 1'), 'x');
    await userEvent.tab();

    await waitFor(() => expect(sent('PATCH')).toHaveLength(2));
    expect(await screen.findByText(t.errors.nameTaken)).toBeVisible();
  });

  it('keeps the focus on Delete and ignores picks while a name is saving', async () => {
    const { sent } = open([tag(1)], () => ({
      'PATCH /api/v1/tags/*': () => new Promise<Response>(() => {}),
    }));
    await screen.findByDisplayValue('Tag 1');
    await userEvent.click(screen.getByRole('button', { name: 'Change color of Tag 1' }));

    await userEvent.type(rowName('Tag 1'), 'x');
    await userEvent.click(screen.getByRole('radio', { name: t.colors.NAVY }));
    expect(sent('PATCH')).toHaveLength(1);
    rowName('Tag 1').focus();
    await userEvent.tab();

    expect(screen.getByRole('button', { name: 'Delete Tag 1' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Delete Tag 1' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('closes the colors on Escape from the color button', async () => {
    open([tag(1)], patching);
    await screen.findByDisplayValue('Tag 1');
    const button = screen.getByRole('button', { name: 'Change color of Tag 1' });

    await userEvent.click(button);
    button.focus();
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });
});

describe('TagsSettings: delete', () => {
  const deleting = (store: { tags: Tag[] }): Routes => ({
    'DELETE /api/v1/tags/*': (_init, url) => {
      store.tags = store.tags.filter((item) => !url.endsWith(item.id));
      return new Response(null, { status: 204 });
    },
  });
  const askToDelete = (name: string) =>
    userEvent.click(screen.getByRole('button', { name: `Delete ${name}` }));

  it.each([
    [0, 'Delete "Tag 1"? No books use it.'],
    [1, 'Delete "Tag 1"? It is on 1 book.'],
    [4, 'Delete "Tag 1"? It is on 4 books.'],
  ])('names a count of %i books', async (bookCount, message) => {
    open([tag(1, { bookCount })], deleting);
    await screen.findByDisplayValue('Tag 1');

    await askToDelete('Tag 1');

    expect(screen.getByText(message)).toBeVisible();
    expect(screen.getByRole('button', { name: t.cancel })).toHaveFocus();
  });

  it.each([
    ['Cancel', () => userEvent.click(screen.getByRole('button', { name: t.cancel }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ])('changes nothing after %s and returns the focus', async (_, close) => {
    const { sent } = open([tag(1)], deleting);
    await screen.findByDisplayValue('Tag 1');

    await askToDelete('Tag 1');
    await close();

    expect(screen.getByRole('button', { name: 'Delete Tag 1' })).toHaveFocus();
    expect(sent('DELETE')).toHaveLength(0);
  });

  it.each([
    ['Tag 1', 'Tag 2'],
    ['Tag 3', 'Tag 2'],
  ])('deletes %s and moves the focus to %s', async (removed, focused) => {
    const { sent } = open([tag(1), tag(2), tag(3)], deleting);
    await screen.findByDisplayValue('Tag 1');

    await askToDelete(removed);
    await userEvent.click(screen.getByRole('button', { name: t.deleteTag }));

    await waitFor(() => expect(screen.queryByDisplayValue(removed)).not.toBeInTheDocument());
    await waitFor(() => expect(rowName(focused)).toHaveFocus());
    expect(sent('DELETE')).toHaveLength(1);
  });

  it('moves the focus to the create field after the last tag', async () => {
    open([tag(1)], deleting);
    await screen.findByDisplayValue('Tag 1');

    await askToDelete('Tag 1');
    await userEvent.click(screen.getByRole('button', { name: t.deleteTag }));

    expect(await screen.findByRole('heading', { name: t.emptyHeading })).toBeVisible();
    await waitFor(() => expect(nameField()).toHaveFocus());
    expect(toasts.success).toHaveBeenCalledWith(t.deleted);
  });

  it('keeps the confirm line when the delete fails', async () => {
    const { sent } = open([tag(1)], () => ({
      'DELETE /api/v1/tags/*': () => problem(500, 'INTERNAL_ERROR'),
    }));
    await screen.findByDisplayValue('Tag 1');

    await askToDelete('Tag 1');
    await userEvent.click(screen.getByRole('button', { name: t.deleteTag }));

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.errors.delete));
    expect(sent('DELETE')).toHaveLength(1);
    expect(screen.getByRole('button', { name: t.deleteTag })).toBeVisible();
  });

  it('does not open the confirm line with the press that saves a changed name', async () => {
    const { sent } = open([tag(1)], () => ({
      'PATCH /api/v1/tags/*': () => new Promise<Response>(() => {}),
    }));
    await screen.findByDisplayValue('Tag 1');

    await userEvent.type(rowName('Tag 1'), 'x');
    await askToDelete('Tag 1');

    expect(sent('PATCH')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: t.deleteTag })).not.toBeInTheDocument();
  });
});

describe('TagsSettings in Spanish', () => {
  const es = messages.es.tagsPage;

  it('shows the name rules and the failures in Spanish', async () => {
    mockApi({
      'GET /api/v1/tags': () => json({ items: [] }),
      'POST /api/v1/tags': () => problem(500, 'INTERNAL_ERROR'),
    });
    render(
      <NextIntlClientProvider locale="es" messages={messages.es}>
        <QueryClientProvider client={new QueryClient()}>
          <TagsSettings />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    const field = await screen.findByRole('textbox', { name: es.newLabel });

    await userEvent.type(field, '{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(es.errors.nameRequired);
    await userEvent.type(field, 'Poesía{Enter}');

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(es.errors.save));
  });
});
