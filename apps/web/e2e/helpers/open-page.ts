import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * The button of the user menu every page of a signed-in user shows, in German and in English. It
 * is pending (`aria-disabled`) until React has hydrated the page (`useHydrated` in `UserMenu`).
 */
const USER_MENU = /^(?:Benutzermenü|User menu)$/u;

/**
 * Waits until a freshly loaded page of a signed-in user takes input. Two things have to be over:
 * React hydrating the page, which the button „Benutzermenü“ tells, and the work React does right
 * after, such as React Aria rebuilding the rows of a table on the client. A click before that can
 * get lost: when React replaces the row between `mousedown` and `mouseup`, the browser fires no
 * `click` (#137). The idle callback runs once the browser has no task left, so after that work.
 *
 * @param page The page of a signed-in user, just loaded.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Playwright's page is a handle on the browser, mutable by design
async function waitUntilReady(page: Page): Promise<void> {
	await expect(page.getByRole('button', { name: USER_MENU })).toBeEnabled();
	await page.evaluate(async () => {
		const { promise, resolve } = Promise.withResolvers<IdleDeadline>();
		requestAnimationFrame(() => {
			requestIdleCallback(resolve);
		});
		await promise;
	});
}

/**
 * Opens a path in a signed-in user's page and waits until the page takes input. Use it instead
 * of `page.goto` wherever the test acts on the page next; a page without a signed-in user has no
 * button „Benutzermenü“ and waits for its own controls.
 *
 * @param page The page of a signed-in user.
 * @param path The path to open.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see waitUntilReady
export async function openPage(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await waitUntilReady(page);
}

/**
 * Reloads a signed-in user's page and waits until it takes input, like {@link openPage}.
 *
 * @param page The page of a signed-in user.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- see waitUntilReady
export async function reloadPage(page: Page): Promise<void> {
	await page.reload();
	await waitUntilReady(page);
}
