'use client';

import { useSyncExternalStore } from 'react';

export const LIBRARY_VIEW_KEY = 'verso:library-view:v1';

export type LibraryView = 'grid' | 'list';

const listeners = new Set<() => void>();
// Holds the choice for this visit when storage refuses to.
let unsaved: LibraryView | null = null;

export function readLibraryView(): LibraryView {
  if (unsaved) return unsaved;
  try {
    return window.localStorage.getItem(LIBRARY_VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export function saveLibraryView(view: LibraryView): void {
  try {
    window.localStorage.setItem(LIBRARY_VIEW_KEY, view);
    unsaved = null;
  } catch {
    unsaved = view;
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Grid or list: a per-device choice, kept out of the URL (SPEC 22). */
export function useLibraryView(): LibraryView {
  return useSyncExternalStore(subscribe, readLibraryView, () => 'grid');
}
