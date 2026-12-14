import { describe, expect, it } from 'vite-plus/test';

import { contentSlugs, missingTranslations } from './translations';

describe(missingTranslations, () => {
	it('a page in both languages is complete', () => {
		expect(missingTranslations(['index', 'en/index'])).toStrictEqual([]);
	});

	it('a German page without its English counterpart', () => {
		expect(missingTranslations(['install/vercel', 'index', 'en/index'])).toStrictEqual([
			'en/install/vercel',
		]);
	});

	it('an English page without its German counterpart', () => {
		expect(missingTranslations(['en/install/docker'])).toStrictEqual(['install/docker']);
	});

	it('the missing pages come sorted', () => {
		expect(missingTranslations(['b', 'a', 'en/c'])).toStrictEqual(['c', 'en/a', 'en/b']);
	});
});

describe(contentSlugs, () => {
	it('every page exists in both languages', async () => {
		const slugs = await contentSlugs(new URL('../content/docs/', import.meta.url));

		expect(slugs).toContain('index');
		expect(missingTranslations(slugs)).toStrictEqual([]);
	});
});
