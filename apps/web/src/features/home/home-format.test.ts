import { describe, expect, it } from 'vitest';
import { firstName } from './home-format';

describe('firstName', () => {
  it('takes the first word', () => {
    expect(firstName('Ada Lovelace')).toBe('Ada');
    expect(firstName('  Ale  ')).toBe('Ale');
  });

  it('keeps a single word and survives an empty name', () => {
    expect(firstName('Borges')).toBe('Borges');
    expect(firstName('')).toBe('');
  });
});
