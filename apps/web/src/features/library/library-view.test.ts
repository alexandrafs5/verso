import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY_VIEW_KEY, readLibraryView, saveLibraryView } from './library-view';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('library view', () => {
  it('is the grid until the user chooses the list', () => {
    expect(readLibraryView()).toBe('grid');
    saveLibraryView('list');
    expect(window.localStorage.getItem(LIBRARY_VIEW_KEY)).toBe('list');
    expect(readLibraryView()).toBe('list');
  });

  it('treats an unknown stored value as the grid', () => {
    window.localStorage.setItem(LIBRARY_VIEW_KEY, 'shelf');
    expect(readLibraryView()).toBe('grid');
  });

  it('still switches when storage is not available', () => {
    const denied = () => {
      throw new Error('denied');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);

    expect(readLibraryView()).toBe('grid');
    saveLibraryView('list');
    expect(readLibraryView()).toBe('list');

    vi.restoreAllMocks();
    saveLibraryView('grid');
  });
});
