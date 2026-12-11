import { describe, expect, it } from 'vitest';
import { parseProfileParams, profileSearchHref } from './profile-params';

describe('parseProfileParams', () => {
  it('defaults to the library tab without a status', () => {
    expect(parseProfileParams(new URLSearchParams())).toEqual({ tab: 'library', status: null });
  });

  it('reads a tab and a status', () => {
    expect(parseProfileParams(new URLSearchParams('tab=reviews'))).toEqual({
      tab: 'reviews',
      status: null,
    });
    expect(parseProfileParams(new URLSearchParams('status=READ'))).toEqual({
      tab: 'library',
      status: 'READ',
    });
  });

  it('treats an invalid value as the default and ignores the status outside the library', () => {
    expect(parseProfileParams(new URLSearchParams('tab=nope&status=LOST'))).toEqual({
      tab: 'library',
      status: null,
    });
    expect(parseProfileParams(new URLSearchParams('tab=highlights&status=READ')).status).toBeNull();
  });
});

describe('profileSearchHref', () => {
  it('leaves defaults out and encodes the username', () => {
    expect(profileSearchHref('ana', { tab: 'library', status: null })).toBe('/u/ana');
    expect(profileSearchHref('ana', { tab: 'library', status: 'READ' })).toBe('/u/ana?status=READ');
    expect(profileSearchHref('ana', { tab: 'highlights', status: 'READ' })).toBe(
      '/u/ana?tab=highlights',
    );
  });
});
