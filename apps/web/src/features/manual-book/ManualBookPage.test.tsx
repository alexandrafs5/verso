import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bodyOf, json, mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { ManualBookPage } from './ManualBookPage';

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

const t = messages.en.manualBook;
const WORK = '0190a000-0000-7000-8000-000000000001';
const EDITION = '0190a000-0000-7000-8000-000000000002';

const work = {
  ref: WORK,
  title: 'Rayuela',
  subtitle: null,
  description: null,
  firstPublishYear: null,
  coverUrl: null,
  authors: [{ ref: 'a1', name: 'Julio Cortázar' }],
  genres: [],
  series: null,
  source: 'MANUAL',
  libraryStatus: null,
};

type Routes = Parameters<typeof mockApi>[0];

function open(routes: Routes = {}) {
  const fetchMock = mockApi({
    'POST /api/v1/books/manual': () => json({ workRef: WORK, editionRef: EDITION }, 201),
    [`GET /api/v1/works/${WORK}`]: () => json(work),
    ...routes,
  });
  renderWithProviders(<ManualBookPage />);
  return fetchMock;
}

const titleField = () => screen.getByRole('textbox', { name: t.fields.title });
const authorField = () => screen.getByRole('textbox', { name: t.authorN.replace('{n}', '1') });
const save = () => screen.getByRole('button', { name: t.save });

async function fillMinimum(user: ReturnType<typeof userEvent.setup>) {
  await user.type(titleField(), 'Rayuela');
  await user.type(authorField(), 'Julio Cortázar');
}

beforeEach(() => {
  toasts.success.mockReset();
  toasts.error.mockReset();
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('ManualBookPage', () => {
  it('shows the empty form with the page count helper and a generated cover', () => {
    open();

    expect(screen.getByRole('heading', { name: t.title })).toBeVisible();
    expect(screen.getByText(t.pageCountHelper)).toBeVisible();
    expect(screen.getByRole('img', { name: /Generated cover/ })).toBeVisible();
    expect(save()).toBeEnabled();
  });

  it('hides the helper once there is a page count', async () => {
    const user = userEvent.setup();
    open();

    await user.type(screen.getByRole('textbox', { name: t.fields.pageCount }), '300');

    expect(screen.queryByText(t.pageCountHelper)).not.toBeInTheDocument();
  });

  it('shows field errors and sends nothing for an empty form', async () => {
    const user = userEvent.setup();
    const fetchMock = open();

    await user.click(save());

    expect(await screen.findByText(t.errors.title)).toBeVisible();
    expect(screen.getByText(t.errors.authors)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('saves, then shows the privacy note and the status picker', async () => {
    const user = userEvent.setup();
    const fetchMock = open();

    await fillMinimum(user);
    await user.type(screen.getByRole('textbox', { name: t.fields.pageCount }), '600');
    await user.click(save());

    expect(await screen.findByRole('heading', { name: t.savedHeading })).toBeVisible();
    expect(screen.getByText(t.privateNote)).toBeVisible();
    expect(await screen.findByRole('button', { name: /Want to read/i })).toBeVisible();
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(bodyOf(call?.[1])).toEqual({
      title: 'Rayuela',
      authors: ['Julio Cortázar'],
      pageCount: 600,
    });
  });

  it('adds and removes author rows', async () => {
    const user = userEvent.setup();
    open();

    await user.click(screen.getByRole('button', { name: t.addAuthor }));
    expect(screen.getAllByRole('textbox', { name: /^Author \d$/ })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: t.removeAuthor.replace('{n}', '2') }));
    expect(screen.getAllByRole('textbox', { name: /^Author \d$/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Remove author/ })).not.toBeInTheDocument();
  });

  it('shows a taken ISBN on the field with a link to search for it', async () => {
    const user = userEvent.setup();
    open({ 'POST /api/v1/books/manual': () => problem(409, 'MANUAL_ISBN_TAKEN') });

    await fillMinimum(user);
    await user.type(screen.getByRole('textbox', { name: t.fields.isbn }), '9780306406157');
    await user.click(save());

    expect(await screen.findByText(t.errors.isbnTaken)).toBeVisible();
    expect(screen.getByRole('link', { name: t.searchThisIsbn })).toHaveAttribute(
      'href',
      '/search?q=9780306406157',
    );
    expect(titleField()).toHaveValue('Rayuela');
  });

  it('keeps the form and offers another try when the save fails', async () => {
    const user = userEvent.setup();
    open({ 'POST /api/v1/books/manual': () => problem(500, 'INTERNAL_ERROR') });

    await fillMinimum(user);
    await user.click(save());

    expect(await screen.findByText(t.errors.create)).toBeVisible();
    expect(titleField()).toHaveValue('Rayuela');
    expect(screen.getByRole('button', { name: t.tryAgain })).toBeEnabled();
  });

  it('creates one book when the button is pressed twice', async () => {
    const user = userEvent.setup();
    let resolve: (response: Response) => void = () => {};
    const fetchMock = open({
      'POST /api/v1/books/manual': () => new Promise<Response>((r) => (resolve = r)),
    });

    await fillMinimum(user);
    await user.click(save());
    const pending = await screen.findByRole('button', { name: t.saving });
    expect(pending).toBeDisabled();
    await user.click(pending);
    resolve(json({ workRef: WORK, editionRef: EDITION }, 201));

    await screen.findByRole('heading', { name: t.savedHeading });
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  it('refuses a cover that is not an image of a supported type', async () => {
    const fetchMock = open();
    const input = screen.getByLabelText(t.fields.cover);

    fireEvent.change(input, {
      target: { files: [new File(['x'], 'cover.gif', { type: 'image/gif' })] },
    });

    expect(await screen.findByText(t.errors.cover.type)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers to continue without a cover when the upload url is unavailable', async () => {
    const user = userEvent.setup();
    const fetchMock = open({
      'POST /api/v1/books/manual/cover-upload-url': () => problem(503, 'STORAGE_UNAVAILABLE'),
    });

    await fillMinimum(user);
    fireEvent.change(screen.getByLabelText(t.fields.cover), {
      target: { files: [new File(['x'], 'cover.png', { type: 'image/png' })] },
    });
    await user.click(save());

    expect(await screen.findByText(t.errors.uploadFailed)).toBeVisible();
    expect(titleField()).toHaveValue('Rayuela');

    await user.click(screen.getByRole('button', { name: t.continueWithoutCover }));
    expect(await screen.findByRole('heading', { name: t.savedHeading })).toBeVisible();
    const create = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === '/api/v1/books/manual' && init?.method === 'POST',
    );
    expect(bodyOf(create?.[1])).not.toHaveProperty('coverPath');
  });

  it('sends the uploaded cover path when the upload works', async () => {
    const user = userEvent.setup();
    const fetchMock = open({
      'POST /api/v1/books/manual/cover-upload-url': () =>
        json({ path: 'covers/u1/c.png', uploadUrl: 'https://storage.test/up', token: 't' }),
      'PUT https://storage.test/up': () => new Response(null, { status: 200 }),
    });

    await fillMinimum(user);
    fireEvent.change(screen.getByLabelText(t.fields.cover), {
      target: { files: [new File(['x'], 'cover.png', { type: 'image/png' })] },
    });
    await user.click(save());

    await screen.findByRole('heading', { name: t.savedHeading });
    await waitFor(() => {
      const create = fetchMock.mock.calls.find(
        ([url, init]) => String(url) === '/api/v1/books/manual' && init?.method === 'POST',
      );
      expect(bodyOf(create?.[1])).toMatchObject({ coverPath: 'covers/u1/c.png' });
    });
  });

  it('starts a new form from "Add another book"', async () => {
    const user = userEvent.setup();
    open();

    await fillMinimum(user);
    await user.click(save());
    await user.click(await screen.findByRole('button', { name: t.addAnother }));

    expect(titleField()).toHaveValue('');
  });
});
