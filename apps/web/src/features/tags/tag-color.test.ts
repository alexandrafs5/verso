import { TAG_COLORS } from '@verso/shared';
import { describe, expect, it } from 'vitest';
import { nextTagColor } from './tag-color';

describe('nextTagColor', () => {
  it('starts with the first color of the palette', () => {
    expect(nextTagColor([])).toBe('WINE');
  });

  it('takes the first unused color', () => {
    expect(nextTagColor([{ color: 'WINE' }, { color: 'BRASS' }])).toBe('TOBACCO');
  });

  it('takes the least used color once every color is in use', () => {
    const all = TAG_COLORS.map((color) => ({ color }));
    expect(nextTagColor([...all, { color: 'WINE' }])).toBe('TOBACCO');
  });
});
