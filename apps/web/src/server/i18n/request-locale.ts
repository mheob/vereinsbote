import type { Locale } from '@/i18n/locale';
import { LOCALE_COOKIE, resolveLocale } from '@/i18n/locale';
import { readCookie } from '@/server/read-cookie';

/**
 * The language of a request: the `locale` cookie, then `Accept-Language`, then German.
 *
 * @param headers The request headers.
 * @returns The locale.
 */
function getRequestLocale(headers: Headers): Locale {
	return resolveLocale({
		acceptLanguage: headers.get('accept-language'),
		cookie: readCookie(headers.get('cookie'), LOCALE_COOKIE),
	});
}

export { getRequestLocale };
