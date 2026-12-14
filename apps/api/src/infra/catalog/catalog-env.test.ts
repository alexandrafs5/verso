import { describe, expect, it } from 'vitest';
import { buildUserAgent, loadCatalogEnv } from './catalog-env.js';

describe('loadCatalogEnv', () => {
  it('uses the configured contact', () => {
    expect(loadCatalogEnv({ OPEN_LIBRARY_CONTACT: 'me@verso.test' })).toEqual({
      OPEN_LIBRARY_CONTACT: 'me@verso.test',
    });
  });

  it('falls back to a placeholder outside production', () => {
    expect(loadCatalogEnv({}).OPEN_LIBRARY_CONTACT).toBe('dev@verso.local');
    expect(loadCatalogEnv({ NODE_ENV: 'development' }).OPEN_LIBRARY_CONTACT).toBe(
      'dev@verso.local',
    );
    expect(loadCatalogEnv({ NODE_ENV: 'test' }).OPEN_LIBRARY_CONTACT).toBe('dev@verso.local');
  });

  it('treats an empty or blank contact as unset', () => {
    expect(loadCatalogEnv({ OPEN_LIBRARY_CONTACT: '' }).OPEN_LIBRARY_CONTACT).toBe(
      'dev@verso.local',
    );
    expect(loadCatalogEnv({ OPEN_LIBRARY_CONTACT: '   ' }).OPEN_LIBRARY_CONTACT).toBe(
      'dev@verso.local',
    );
  });

  it('fails in production when the contact is missing or empty', () => {
    expect(() => loadCatalogEnv({ NODE_ENV: 'production' })).toThrow(/OPEN_LIBRARY_CONTACT/);
    expect(() => loadCatalogEnv({ NODE_ENV: 'production', OPEN_LIBRARY_CONTACT: '' })).toThrow(
      /OPEN_LIBRARY_CONTACT/,
    );
  });

  it('boots in production with a contact', () => {
    expect(
      loadCatalogEnv({ NODE_ENV: 'production', OPEN_LIBRARY_CONTACT: 'ops@verso.test' })
        .OPEN_LIBRARY_CONTACT,
    ).toBe('ops@verso.test');
  });

  it('counts an example address as unset, which Wikimedia would reject', () => {
    for (const contact of ['you@example.com', 'https://example.org/verso']) {
      expect(loadCatalogEnv({ OPEN_LIBRARY_CONTACT: contact }).OPEN_LIBRARY_CONTACT).toBe(
        'dev@verso.local',
      );
      expect(() =>
        loadCatalogEnv({ NODE_ENV: 'production', OPEN_LIBRARY_CONTACT: contact }),
      ).toThrow(/OPEN_LIBRARY_CONTACT/);
    }
  });
});

describe('loadCatalogEnv base URL override', () => {
  it('passes the Wikimedia base URL outside production and refuses it in production', () => {
    const url = 'http://localhost:4100/wikimedia';
    expect(loadCatalogEnv({ WIKIMEDIA_BASE_URL: url }).WIKIMEDIA_BASE_URL).toBe(url);
    expect(() => loadCatalogEnv({ WIKIMEDIA_BASE_URL: 'not a url' })).toThrow(/WIKIMEDIA_BASE_URL/);
    expect(() =>
      loadCatalogEnv({
        NODE_ENV: 'production',
        OPEN_LIBRARY_CONTACT: 'a@b.c',
        WIKIMEDIA_BASE_URL: url,
      }),
    ).toThrow(/WIKIMEDIA_BASE_URL/);
  });

  it('passes a base URL outside production', () => {
    expect(loadCatalogEnv({ OPEN_LIBRARY_BASE_URL: 'http://localhost:4100' })).toEqual({
      OPEN_LIBRARY_CONTACT: 'dev@verso.local',
      OPEN_LIBRARY_BASE_URL: 'http://localhost:4100',
    });
  });

  it('rejects an invalid base URL and any base URL in production', () => {
    expect(() => loadCatalogEnv({ OPEN_LIBRARY_BASE_URL: 'not a url' })).toThrow(
      /OPEN_LIBRARY_BASE_URL/,
    );
    expect(() =>
      loadCatalogEnv({
        NODE_ENV: 'production',
        OPEN_LIBRARY_CONTACT: 'a@b.c',
        OPEN_LIBRARY_BASE_URL: 'http://localhost:4100',
      }),
    ).toThrow(/OPEN_LIBRARY_BASE_URL/);
  });
});

describe('buildUserAgent', () => {
  it('formats the Open Library User-Agent', () => {
    expect(buildUserAgent('me@example.org')).toBe('Verso/1.0 (me@example.org)');
  });
});
