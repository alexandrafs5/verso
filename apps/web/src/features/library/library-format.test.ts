import { describe, expect, it } from 'vitest';
import { formatRating } from './library-format';

describe('formatRating', () => {
  it('follows the style of the user', () => {
    expect(formatRating(73, 'HUNDRED', 'en')).toBe('73');
    expect(formatRating(73, 'DECIMAL_10', 'en')).toBe('7.3');
    expect(formatRating(70, 'STARS_HALF', 'en')).toBe('3.5');
    expect(formatRating(80, 'STARS_WHOLE', 'en')).toBe('4');
  });

  it('uses the decimal separator of the locale and keeps a trailing zero', () => {
    expect(formatRating(73, 'DECIMAL_10', 'es')).toBe('7,3');
    expect(formatRating(70, 'DECIMAL_10', 'en')).toBe('7.0');
  });
});
