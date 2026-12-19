import { describe, expect, it } from 'vite-plus/test';

import { parseSidebar, parseTheme, preferenceCookie } from './preferences';

describe(parseTheme, () => {
	it('keeps a chosen theme', () => {
		expect(parseTheme('dark')).toBe('dark');
		expect(parseTheme('light')).toBe('light');
		expect(parseTheme('system')).toBe('system');
	});

	it.each([null, '', 'purple', 'DARK', ' dark'])('treats %j as the system theme', (value) => {
		expect(parseTheme(value)).toBe('system');
	});
});

describe(parseSidebar, () => {
	it('keeps a collapsed sidebar', () => {
		expect(parseSidebar('collapsed')).toBe('collapsed');
	});

	it.each([null, '', 'expanded', 'xyz', 'Collapsed'])('expands the sidebar for %j', (value) => {
		expect(parseSidebar(value)).toBe('expanded');
	});
});

describe(preferenceCookie, () => {
	it('keeps the value for a year on every page, secure over HTTPS', () => {
		expect(preferenceCookie('theme', 'dark', true)).toBe(
			'theme=dark; path=/; max-age=31536000; samesite=lax; secure',
		);
	});

	it('leaves out secure over plain HTTP', () => {
		expect(preferenceCookie('sidebar', 'collapsed', false)).toBe(
			'sidebar=collapsed; path=/; max-age=31536000; samesite=lax',
		);
	});
});
