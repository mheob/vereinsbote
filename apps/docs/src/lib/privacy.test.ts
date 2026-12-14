import { describe, expect, it } from 'vite-plus/test';

import { asOfText, formatAsOf, privacyLocale } from './privacy';

describe(privacyLocale, () => {
	it('takes German for a German page', () => {
		expect(privacyLocale('de')).toBe('de');
	});

	it('takes English for an English page', () => {
		expect(privacyLocale('en')).toBe('en');
	});

	it('takes English for any other language', () => {
		expect(privacyLocale('fr')).toBe('en');
	});
});

describe(formatAsOf, () => {
	it('writes the day as a long German date', () => {
		expect(formatAsOf('2026-12-12', 'de')).toBe('12. Dezember 2026');
	});

	it('writes the day as a long English date', () => {
		expect(formatAsOf('2026-12-12', 'en')).toBe('December 12, 2026');
	});

	it('keeps the day in every time zone', () => {
		expect(formatAsOf('2026-01-01', 'en')).toBe('January 1, 2026');
	});
});

describe(asOfText, () => {
	it('names the day in German like the app', () => {
		expect(asOfText('2026-12-12', 'de')).toBe('Stand: 12. Dezember 2026');
	});

	it('names the day in English like the app', () => {
		expect(asOfText('2026-12-12', 'en')).toBe('As of December 12, 2026');
	});
});
