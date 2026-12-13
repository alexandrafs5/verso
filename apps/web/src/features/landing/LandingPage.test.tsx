import { render, screen } from '@testing-library/react';
import { messages } from '@verso/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from './LandingPage';

const replace = vi.fn();
let user: { id: string } | null = null;

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: user ? { user } : null }),
}));

const t = messages.en.landing;

beforeEach(() => {
  user = null;
  replace.mockClear();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response())),
  );
});

function setup() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <LandingPage />
    </NextIntlClientProvider>,
  );
}

describe('LandingPage', () => {
  it('has one headline and the subheadline', () => {
    setup();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.headline);
    expect(screen.getByText(t.subheadline)).toBeInTheDocument();
  });

  it('sends every call to action to sign-up and every sign-in link to sign-in', () => {
    setup();
    for (const link of screen.getAllByRole('link', { name: t.createAccount })) {
      expect(link).toHaveAttribute('href', '/sign-up');
    }
    for (const link of screen.getAllByRole('link', { name: t.signIn })) {
      expect(link).toHaveAttribute('href', '/sign-in');
    }
  });

  it('shows the two previews in both themes with alt text', () => {
    setup();
    expect(screen.getAllByRole('img', { name: t.preview.libraryAlt })).toHaveLength(2);
    expect(screen.getAllByRole('img', { name: t.preview.bookAlt })).toHaveLength(2);
  });

  it('hides the decorative bookshelf from screen readers', () => {
    setup();
    expect(screen.getByText('Middlemarch').closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('links the repository in the footer', () => {
    setup();
    expect(screen.getByRole('link', { name: t.footer.github })).toHaveAttribute(
      'href',
      'https://github.com/alexandrafs5/verso',
    );
  });

  it('shows the four features, the three reasons and the final call to action', () => {
    setup();
    for (const name of [
      ...Object.values(t.features).map((feature) => feature.title),
      t.why.editions.title,
      t.why.privacy.title,
      t.why.readers.title,
      t.cta.title,
    ]) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
  });

  it('sends one wake-up ping and leaves a visitor on the page', () => {
    setup();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/api/health', expect.anything());
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends a signed-in user home', () => {
    user = { id: 'u1' };
    setup();
    expect(replace).toHaveBeenCalledWith('/home');
  });
});
