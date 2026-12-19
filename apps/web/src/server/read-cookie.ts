/**
 * Reads one cookie from a `Cookie` header.
 *
 * @param cookieHeader The `Cookie` header, or null without one.
 * @param name The cookie name.
 * @returns The value of the first cookie with that name, or null.
 */
function readCookie(cookieHeader: string | null, name: string): string | null {
	if (cookieHeader === null) return null;
	for (const pair of cookieHeader.split(';')) {
		const [cookieName = '', ...value] = pair.split('=');
		if (value.length > 0 && cookieName.trim() === name) return value.join('=').trim();
	}
	return null;
}

export { readCookie };
