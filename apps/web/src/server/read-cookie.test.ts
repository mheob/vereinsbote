import { describe, expect, it } from 'vite-plus/test';

import { readCookie } from './read-cookie';

describe(readCookie, () => {
	it('reads the cookie with exactly that name', () => {
		const header = 'better-auth.session_token=abc; xtheme=light; theme=dark; theme_x=light';

		expect(readCookie(header, 'theme')).toBe('dark');
	});

	it('takes the first of two cookies with the same name', () => {
		expect(readCookie('theme=light; theme=dark', 'theme')).toBe('light');
	});

	it('keeps an equals sign inside the value and trims spaces', () => {
		expect(readCookie('token = a=b= ', 'token')).toBe('a=b=');
	});

	it('gives null without the cookie or without a header', () => {
		expect(readCookie('locale=de', 'theme')).toBeNull();
		expect(readCookie(null, 'theme')).toBeNull();
	});
});
