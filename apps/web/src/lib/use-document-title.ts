'use client';

import { useEffect } from 'react';
import { pageTitle } from './page-title';

/**
 * Replaces the section title of the route with the name of what is on screen, once it loads.
 * Nothing changes while `name` is undefined.
 */
export function useDocumentTitle(name: string | undefined) {
  useEffect(() => {
    if (name) document.title = pageTitle(name);
  }, [name]);
}
