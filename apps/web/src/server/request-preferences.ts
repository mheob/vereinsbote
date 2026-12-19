import type { SidebarState, ThemePreference } from '@/preferences/preferences';
import { parseSidebar, parseTheme, SIDEBAR_COOKIE, THEME_COOKIE } from '@/preferences/preferences';
import { readCookie } from '@/server/read-cookie';

/**
 * The look a request asks for: the `theme` and `sidebar` cookies, else the system's theme and an
 * expanded sidebar.
 *
 * @param headers The request headers.
 * @returns The theme and the state of the sidebar.
 */
function getRequestPreferences(
	headers: Headers,
): Readonly<{ sidebar: SidebarState; theme: ThemePreference }> {
	const cookies = headers.get('cookie');
	return {
		sidebar: parseSidebar(readCookie(cookies, SIDEBAR_COOKIE)),
		theme: parseTheme(readCookie(cookies, THEME_COOKIE)),
	};
}

export { getRequestPreferences };
