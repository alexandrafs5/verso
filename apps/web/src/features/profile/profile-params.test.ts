import { describe, expect, it } from 'vitest';
import { parseProfileParams, profileSearchHref } from './profile-params';

describe('parseProfileParams', () => {
  it('defaults to the library tab without a status', () => {
    expect(parseProfileParams(new URLSearchParams())).toEqual({
      tab: 'library',
      status: null,
      list: null,
    });
  });

  it('reads a tab and a status', () => {
    expect(parseProfileParams(new URLSearchParams('tab=reviews'))).toEqual({
      tab: 'reviews',
      status: null,
      list: null,
    });
    expect(parseProfileParams(new URLSearchParams('status=READ'))).toEqual({
      tab: 'library',
      status: 'READ',
      list: null,
    });
  });

  it('treats an invalid value as the default and ignores the status outside the library', () => {
    expect(parseProfileParams(new URLSearchParams('tab=nope&status=LOST'))).toEqual({
      tab: 'library',
      status: null,
      list: null,
    });
    expect(parseProfileParams(new URLSearchParams('tab=highlights&status=READ')).status).toBeNull();
  });
});

describe('profileSearchHref', () => {
  it('leaves defaults out and encodes the username', () => {
    expect(profileSearchHref('ana', { tab: 'library', status: null, list: null })).toBe('/u/ana');
    expect(profileSearchHref('ana', { tab: 'library', status: 'READ', list: null })).toBe(
      '/u/ana?status=READ',
    );
    expect(profileSearchHref('ana', { tab: 'highlights', status: 'READ', list: null })).toBe(
      '/u/ana?tab=highlights',
    );
  });
});

describe('the list param', () => {
  it('reads followers and following and ignores anything else', () => {
    expect(parseProfileParams(new URLSearchParams('list=followers')).list).toBe('followers');
    expect(parseProfileParams(new URLSearchParams('list=following')).list).toBe('following');
    expect(parseProfileParams(new URLSearchParams('list=blocked')).list).toBeNull();
  });

  it('keeps the tab and writes the list into the URL', () => {
    expect(profileSearchHref('ana', { tab: 'reviews', status: null, list: 'followers' })).toBe(
      '/u/ana?tab=reviews&list=followers',
    );
    expect(profileSearchHref('ana', { tab: 'library', status: null, list: 'following' })).toBe(
      '/u/ana?list=following',
    );
  });
});
