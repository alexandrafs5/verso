import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@verso/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, problem, renderWithProviders } from '../onboarding/test-utils';
import { ExportLibrary } from './ExportLibrary';

const toasts = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

const saveFile = vi.hoisted(() => vi.fn());
vi.mock('./save-file', () => ({ saveFile }));

const t = messages.en.dataPage;
const file = (name: string) =>
  new Response('data', { headers: { 'Content-Disposition': `attachment; filename="${name}"` } });

beforeEach(() => {
  toasts.error.mockReset();
  saveFile.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('Settings: export', () => {
  it.each([
    [t.exportCsv, 'csv'],
    [t.exportJson, 'json'],
  ])('saves the file of "%s" under the name the API sends', async (label, format) => {
    const fetchMock = mockApi({
      'GET /api/v1/me/export': () => file(`verso-library-2026-12-12.${format}`),
    });
    renderWithProviders(<ExportLibrary />);

    await userEvent.click(screen.getByRole('button', { name: label }));

    await waitFor(() =>
      expect(saveFile).toHaveBeenCalledWith(
        expect.anything(),
        `verso-library-2026-12-12.${format}`,
      ),
    );
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(`format=${format}`);
  });

  it('shows a busy label, ignores a second click and keeps the other button usable', async () => {
    let answer: (response: Response) => void = () => {};
    const fetchMock = mockApi({
      'GET /api/v1/me/export': () => new Promise<Response>((resolve) => (answer = resolve)),
    });
    renderWithProviders(<ExportLibrary />);

    await userEvent.click(screen.getByRole('button', { name: t.exportCsv }));
    const busy = screen.getByRole('button', { name: t.exportPreparing });
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByRole('status')[0]).toHaveTextContent(t.exportPreparing);
    await userEvent.click(busy);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: t.exportJson })).toHaveAttribute(
      'aria-disabled',
      'false',
    );

    answer(file('verso-library-2026-12-12.csv'));
    expect(await screen.findByRole('button', { name: t.exportCsv })).toBeVisible();
  });

  it.each([
    ['VALIDATION_ERROR', 400, t.exportError],
    ['RATE_LIMITED', 429, messages.en.common.rateLimited],
  ])('shows a toast on %s and enables the button again', async (code, status, message) => {
    mockApi({ 'GET /api/v1/me/export': () => problem(status, code) });
    renderWithProviders(<ExportLibrary />);

    await userEvent.click(screen.getByRole('button', { name: t.exportCsv }));

    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(message));
    expect(screen.getByRole('button', { name: t.exportCsv })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
    expect(saveFile).not.toHaveBeenCalled();
  });
});
