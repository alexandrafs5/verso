import { describe, expect, it } from 'vitest';
import { safeNextPath } from './safe-next';

describe('safeNextPath', () => {
  it('keeps an in-app path', () => {
    expect(safeNextPath('/u/maria')).toBe('/u/maria');
    expect(safeNextPath('/u/maria?tab=reviews')).toBe('/u/maria?tab=reviews');
  });

  it.each([
    'https://evil.test',
    '//evil.test',
    '/\\evil',
    'javascript:alert(1)',
    '',
    'u/maria',
    '/u/ma ria',
    '/u/maria\n',
  ])('rejects %j', (value) => {
    expect(safeNextPath(value)).toBeNull();
  });

  it('rejects a missing value', () => {
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
  });
});
