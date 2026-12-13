import type { Page } from '@playwright/test';
import { settle } from './a11y';

/**
 * Controls on screen smaller than 44 x 44 px. Left out: links inside a line of text, the cells of
 * the stats calendar (SPEC 60) and what only a screen reader or a focused keyboard sees. A control
 * inside a label counts with the size of the label.
 */
export async function smallTargets(page: Page) {
  await settle(page);
  return page.evaluate(() => {
    const controls =
      'button, a[href], input, select, textarea, summary, [role=tab], [role=radio], [role=checkbox], [role=switch], [role=combobox], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option]';
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(controls)) {
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || (el.tagName === 'A' && style.display === 'inline')) {
        continue;
      }
      // A radio or checkbox drawn by its label is hidden on purpose: the label is the target.
      const label = el.closest('label');
      const skipped = label ? 'nextjs-portal, [aria-hidden=true], [role=grid]' : undefined;
      if (el.closest(skipped ?? 'nextjs-portal, .sr-only, [aria-hidden=true], [role=grid]')) {
        continue;
      }
      const box = (label ?? el).getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      if (box.width >= 43.5 && box.height >= 43.5) continue;
      const name = el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('name') ?? '';
      small.push(
        `${el.tagName.toLowerCase()} "${name.trim().slice(0, 40)}" ${Math.round(box.width)}x${Math.round(box.height)}`,
      );
    }
    return [...new Set(small)];
  });
}

/** Pixels the page scrolls sideways. */
export const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
