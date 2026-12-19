import { describe, expect, it } from 'vite-plus/test';

import type { PreferenceDocument } from './apply-preferences';
import { applyTheme, storeSidebar } from './apply-preferences';

/**
 * A stand-in for `document`: the cookie setter keeps the last cookie written.
 *
 * @param theme The `data-theme` the page starts with.
 * @returns The document.
 */
function fakeDocument(theme?: string): PreferenceDocument {
	return { cookie: '', documentElement: { dataset: theme === undefined ? {} : { theme } } };
}

describe(applyTheme, () => {
	it('sets a chosen theme on the root and in the cookie', () => {
		const page = fakeDocument();
		applyTheme('dark', page, true);

		expect(page.documentElement.dataset.theme).toBe('dark');
		expect(page.cookie).toBe('theme=dark; path=/; max-age=31536000; samesite=lax; secure');
	});

	it('leaves the system theme to the browser', () => {
		const page = fakeDocument('light');
		applyTheme('system', page, false);

		expect(page.documentElement.dataset).not.toHaveProperty('theme');
		expect(page.cookie).toBe('theme=system; path=/; max-age=31536000; samesite=lax');
	});
});

describe(storeSidebar, () => {
	it('keeps the state of the sidebar in its cookie', () => {
		const page = fakeDocument();
		storeSidebar('collapsed', page, false);

		expect(page.cookie).toBe('sidebar=collapsed; path=/; max-age=31536000; samesite=lax');
	});
});
