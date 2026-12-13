import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';

/**
 * Rules reported to the project, not hidden: each has its own test in `a11y.spec.ts` or a note here.
 * - document-title: no page sets a <title> (see "every page has a document title").
 * - label-content-name-mismatch: the avatar button shows initials but is named "Account menu".
 */
const REPORTED = ['document-title', 'label-content-name-mismatch'];

/** Waits for the finite animations to end: a dialog that fades or grows reads wrong. */
export const settle = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );

/** WCAG 2.1 A and AA rules. The page must be settled before the scan. */
export async function scan(page: Page, extraSkip: string[] = []) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .disableRules([...REPORTED, ...extraSkip])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes[0]?.target.join(' ')}`),
  ).toEqual([]);
}
