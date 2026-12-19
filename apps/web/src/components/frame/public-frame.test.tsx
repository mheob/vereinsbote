import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';

import { LocaleProvider } from '@/i18n/use-t';

import { PublicCard, PublicFrame } from './public-frame';

const CONTENT = 'Inhalt';

describe(PublicFrame, () => {
	it('has language and theme but no navigation', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="de">
				<PublicFrame theme="system" userName={null}>
					{CONTENT}
				</PublicFrame>
			</LocaleProvider>,
		);

		expect(html).not.toContain('<nav');
		expect(html).toMatch(/<button[^>]*aria-label="Darstellung"/u);
		expect(html).toContain('lang="en"');
		expect(html).not.toContain('Benutzermenü');
		expect(html).toMatch(/<main id="main-content"[^>]*>.*Inhalt/u);
	});

	it('offers the user menu to a signed-in user', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="de">
				<PublicFrame theme="dark" userName="Kim Muster">
					{CONTENT}
				</PublicFrame>
			</LocaleProvider>,
		);

		expect(html).toContain('aria-label="Benutzermenü"');
	});
});

describe(PublicCard, () => {
	it('centres the page on a card under the logo', () => {
		const html = renderToStaticMarkup(
			<LocaleProvider locale="de">
				<PublicCard>{CONTENT}</PublicCard>
			</LocaleProvider>,
		);

		expect(html).toMatch(
			/<svg[^>]*aria-hidden="true".*Vereins<span class="text-brand">Bote<\/span>.*rounded-card[^>]*>.*Inhalt/u,
		);
		expect(html).toContain('max-w-md');
	});
});
