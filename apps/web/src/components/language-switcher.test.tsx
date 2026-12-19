import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';

import { LanguageSwitcher } from './language-switcher';

describe(LanguageSwitcher, () => {
	it('outlines the current language, so it shows by more than a shade of grey', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="de">
				<LanguageSwitcher />
			</LocaleProvider>,
		);

		expect(html).toMatch(/<button[^>]*class="[^"]*\baria-\[current=true\]:ring-1\b/u);
		expect(html).toMatch(/<button[^>]*class="[^"]*\baria-\[current=true\]:ring-line-strong\b/u);
	});
});
