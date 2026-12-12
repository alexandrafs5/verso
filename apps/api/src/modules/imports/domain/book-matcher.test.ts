import { describe, expect, it } from 'vitest';
import { BookMatcher, normalizeTitle, surname } from './book-matcher.js';

const matcher = new BookMatcher();
const dune = { olWorkKey: 'OL1W', title: 'Dune', authors: ['Frank Herbert'] };

describe('normalizeTitle', () => {
  it.each([
    ['Dune (Dune, #1)', 'dune'],
    ['The Name of the Wind (The Kingkiller Chronicle, #1)', 'the name of the wind'],
    ['Cien años de soledad', 'cien anos de soledad'],
    ['Sapiens: A Brief History of Humankind', 'sapiens'],
    ["Harry Potter and the Philosopher's Stone", 'harry potter and the philosopher s stone'],
  ])('%j becomes %j', (title, expected) => {
    expect(normalizeTitle(title)).toBe(expected);
  });
});

describe('surname', () => {
  it.each([
    ['Frank Herbert', 'herbert'],
    ['J. K. Rowling', 'rowling'],
    ['Rowling, J.K.', 'rowling'],
    ['Gabriel García Márquez', 'marquez'],
    ['', ''],
  ])('%j gives %j', (name, expected) => {
    expect(surname(name)).toBe(expected);
  });
});

describe('BookMatcher.pick', () => {
  it('accepts the top result with the same title and author surname', () => {
    expect(matcher.pick({ title: 'Dune (Dune, #1)', author: 'Frank Herbert' }, [dune])).toBe(dune);
  });

  it('accepts when any author of the result matches', () => {
    const book = {
      olWorkKey: 'OL2W',
      title: 'Good Omens',
      authors: ['Neil Gaiman', 'Terry Pratchett'],
    };
    expect(matcher.pick({ title: 'Good Omens', author: 'Terry Pratchett' }, [book])).toBe(book);
  });

  it('rejects a different author', () => {
    expect(matcher.pick({ title: 'Dune', author: 'Brian Smith' }, [dune])).toBeNull();
  });

  it('rejects a different title', () => {
    expect(matcher.pick({ title: 'Dune Messiah', author: 'Frank Herbert' }, [dune])).toBeNull();
  });

  it('looks at the top result only', () => {
    const other = { olWorkKey: 'OL3W', title: 'Other', authors: ['Someone Else'] };
    expect(matcher.pick({ title: 'Dune', author: 'Frank Herbert' }, [other, dune])).toBeNull();
  });

  it('rejects an empty list, an empty title and an empty author', () => {
    expect(matcher.pick({ title: 'Dune', author: 'Frank Herbert' }, [])).toBeNull();
    expect(matcher.pick({ title: '', author: 'Frank Herbert' }, [dune])).toBeNull();
    expect(matcher.pick({ title: 'Dune', author: '' }, [dune])).toBeNull();
  });
});
