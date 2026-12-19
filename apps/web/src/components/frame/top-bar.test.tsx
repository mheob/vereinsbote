import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';

import { initials } from './initials';
import { ThemeMenu } from './theme-menu';
import { UserMenu } from './user-menu';

describe(ThemeMenu, () => {
	it('is a button named „Darstellung“', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="de">
				<ThemeMenu current="dark" />
			</LocaleProvider>,
		);

		expect(html).toMatch(/<button[^>]*aria-label="Darstellung"/u);
		expect(html).toContain('aria-haspopup="true"');
	});
});

describe(UserMenu, () => {
	it('is a button named „Benutzermenü“ that does nothing before hydration', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="de">
				<UserMenu userName="Kim Muster" />
			</LocaleProvider>,
		);

		expect(html).toMatch(/<button[^>]*aria-label="Benutzermenü"/u);
		expect(html).toContain('aria-disabled="true"');
		expect(html).toContain('KM');
	});
});

describe(initials, () => {
	it('takes the first letters of the first and the last name', () => {
		expect(initials('Kim Anna Muster')).toBe('KM');
		expect(initials('kim')).toBe('K');
		expect(initials('  ')).toBe('');
	});
});
