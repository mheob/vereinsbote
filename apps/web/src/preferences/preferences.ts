/*
 * The user's choices for the look of the interface: the theme and whether the sidebar is collapsed.
 * Both live in cookies the browser writes, so the server renders the page with them from the first
 * byte (no flash of the wrong theme or width, no inline script). They hold no personal data.
 */

/** `system` follows the operating system (`prefers-color-scheme`). */
type ThemePreference = 'dark' | 'light' | 'system';

type SidebarState = 'collapsed' | 'expanded';

const THEME_COOKIE = 'theme';
const SIDEBAR_COOKIE = 'sidebar';

/** One year. */
const PREFERENCE_MAX_AGE_SECONDS = 31_536_000;

const THEMES: readonly ThemePreference[] = ['dark', 'light', 'system'];

/**
 * The theme of a cookie value; anything unknown is the system's.
 *
 * @param value The cookie value, or null without the cookie.
 * @returns The theme.
 */
function parseTheme(value: string | null): ThemePreference {
	return THEMES.find((theme) => theme === value) ?? 'system';
}

/**
 * The sidebar of a cookie value; anything but `collapsed` is expanded.
 *
 * @param value The cookie value, or null without the cookie.
 * @returns The state of the sidebar.
 */
function parseSidebar(value: string | null): SidebarState {
	return value === 'collapsed' ? 'collapsed' : 'expanded';
}

/**
 * The text for `document.cookie` that keeps a choice for a year on every page.
 *
 * @param name The cookie name.
 * @param value The value.
 * @param secure Whether the page is served over HTTPS.
 * @returns The cookie string.
 */
function preferenceCookie(name: string, value: string, secure: boolean): string {
	const cookie = `${name}=${value}; path=/; max-age=${PREFERENCE_MAX_AGE_SECONDS}; samesite=lax`;
	return secure ? `${cookie}; secure` : cookie;
}

export { parseSidebar, parseTheme, preferenceCookie, SIDEBAR_COOKIE, THEME_COOKIE };
export type { SidebarState, ThemePreference };
