import type { SidebarState, ThemePreference } from '@/preferences/preferences';
import { preferenceCookie, SIDEBAR_COOKIE, THEME_COOKIE } from '@/preferences/preferences';

/** The part of `document` the preferences write: its cookie and the root's `data-*`. */
interface PreferenceDocument {
	cookie: string;
	documentElement: { dataset: DOMStringMap };
}

/**
 * Applies a chosen theme at once and keeps it for the next requests: `data-theme` on `<html>`
 * (removed for `system`, which leaves it to `prefers-color-scheme`) and the `theme` cookie, which
 * the server reads to render the next page in it.
 *
 * @param choice The chosen theme.
 * @param page The document (`document` in the browser).
 * @param secure Whether the cookie is `secure` (HTTPS).
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it writes the document's cookie and the root's dataset
function applyTheme(choice: ThemePreference, page: PreferenceDocument, secure: boolean): void {
	const { dataset } = page.documentElement;
	if (choice === 'system') delete dataset.theme;
	else dataset.theme = choice;
	page.cookie = preferenceCookie(THEME_COOKIE, choice, secure);
}

/**
 * Keeps the state of the sidebar in the `sidebar` cookie, which the server reads to render the
 * next page with it.
 *
 * @param state Expanded or collapsed.
 * @param page The document (`document` in the browser).
 * @param secure Whether the cookie is `secure` (HTTPS).
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it writes the document's cookie
function storeSidebar(state: SidebarState, page: PreferenceDocument, secure: boolean): void {
	page.cookie = preferenceCookie(SIDEBAR_COOKIE, state, secure);
}

/**
 * Whether the page runs over HTTPS, so its preference cookies are `secure`.
 *
 * @returns True on HTTPS.
 */
function isSecurePage(): boolean {
	return globalThis.location.protocol === 'https:';
}

export { applyTheme, isSecurePage, storeSidebar };
export type { PreferenceDocument };
