import { describe, expect, it } from 'vitest';
import { pageTitle } from './page-title';

describe('pageTitle', () => {
  it('puts the page first and the product last', () => {
    expect(pageTitle('Dracula')).toBe('Dracula · Verso');
  });
});
