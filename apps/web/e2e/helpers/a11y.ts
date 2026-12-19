import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/** WCAG 2.2 AA, the level the app meets (Spec 6.9). */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * React Aria's live announcer, a visually hidden region of its own outside the app's markup. A
 * focused button that turns pending announces its label as `<div role="img" aria-labelledby>`;
 * when the button is gone before the entry expires (7 s, e.g. after the setup redirects), the
 * entry names nothing and axe reports `role-img-alt`, although it was read while the button
 * existed. The page's own live regions are checked as usual.
 */
const LIVE_ANNOUNCER = '[data-live-announcer]';

/** The colour schemes the app has; axe checks each (Design 7). */
const SCHEMES = ['light', 'dark'] as const;

/**
 * Runs axe on the page in one colour scheme and lists each rule it breaks with its elements.
 *
 * @param page The page to check.
 * @param exclude Selectors of parts to leave out.
 * @returns The violations.
 */
async function violationsOf(
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
	page: Page,
	exclude: readonly string[],
): Promise<readonly Readonly<{ elements: readonly string[]; rule: string }>[]> {
	const builder = new AxeBuilder({ page }).withTags(WCAG_TAGS).exclude(LIVE_ANNOUNCER);
	for (const selector of exclude) builder.exclude(selector);
	const { violations } = await builder.analyze();
	return violations.map(({ id, nodes }) => ({ elements: nodes.map(({ html }) => html), rule: id }));
}

/**
 * Runs axe on the page as it is now, first in the light, then in the dark colour scheme, and
 * fails on any violation of WCAG 2.2 AA. The failure names the scheme and lists each rule with
 * the elements that break it. A page without a chosen theme follows the scheme; afterwards the
 * page gets back the scheme of its context.
 *
 * @param page The page to check.
 * @param exclude Selectors of parts to leave out, e.g. a frame that shows a user's own design
 * (the weak colours of a mail are not a defect of the app).
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
async function expectNoA11yViolations(page: Page, exclude: readonly string[] = []): Promise<void> {
	try {
		for (const scheme of SCHEMES) {
			// oxlint-disable-next-line no-await-in-loop -- one scheme after the other on the same page
			await page.emulateMedia({ colorScheme: scheme });
			// oxlint-disable-next-line no-await-in-loop -- see above
			const found = await violationsOf(page, exclude);
			expect(found, `axe violations (${scheme}) on ${page.url()}`).toEqual([]);
		}
	} finally {
		await page.emulateMedia({ colorScheme: null });
	}
}

export { expectNoA11yViolations };
