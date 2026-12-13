import { render, screen } from '@testing-library/react';
import { messages } from '@verso/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { LandingPage } from './LandingPage';

const t = messages.en.landing;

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

  it('links the repository in the footer', () => {
    setup();
    expect(screen.getByRole('link', { name: t.footer.github })).toHaveAttribute(
      'href',
      'https://github.com/alexandrafs5/verso',
    );
  });
});
