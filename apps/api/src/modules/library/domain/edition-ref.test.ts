import { describe, expect, it } from 'vitest';
import { editionRefOf } from './edition-ref.js';

describe('editionRefOf', () => {
  it('prefers the Open Library key', () => {
    expect(editionRefOf({ id: 'local', olEditionKey: 'OL1M' })).toBe('ol:OL1M');
  });

  it('falls back to the local id', () => {
    expect(editionRefOf({ id: 'local', olEditionKey: null })).toBe('local');
  });
});
