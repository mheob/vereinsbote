import { describe, expect, it } from 'vite-plus/test';

import { getRequestPreferences } from './request-preferences';

describe(getRequestPreferences, () => {
	it('reads the theme and the sidebar from their cookies', () => {
		const headers = new Headers({ cookie: 'locale=de; theme=dark; sidebar=collapsed' });

		expect(getRequestPreferences(headers)).toStrictEqual({ sidebar: 'collapsed', theme: 'dark' });
	});

	it('follows the system with an expanded sidebar without cookies', () => {
		expect(getRequestPreferences(new Headers())).toStrictEqual({
			sidebar: 'expanded',
			theme: 'system',
		});
	});

	it('ignores values it does not know', () => {
		const headers = new Headers({ cookie: 'theme=purple; sidebar=xyz' });

		expect(getRequestPreferences(headers)).toStrictEqual({ sidebar: 'expanded', theme: 'system' });
	});
});
