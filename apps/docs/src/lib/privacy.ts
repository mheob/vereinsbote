import type { PrivacyLocale } from '@vereinsbote/privacy';

/**
 * The language of the privacy templates for a page: German for a German page, English for every
 * other one, as the package knows only these two.
 *
 * @param lang The language of the page.
 * @returns The language of the templates.
 */
export function privacyLocale(lang: string): PrivacyLocale {
	return lang === 'de' ? 'de' : 'en';
}

/**
 * The day a template's facts were checked, as a long date of the page's language. The day is read
 * in UTC, so the date stays the same in every time zone of the build.
 *
 * @param asOf The day, `YYYY-MM-DD`.
 * @param lang The language of the page.
 * @returns The date, e.g. `12. Dezember 2026` or `December 12, 2026`.
 */
export function formatAsOf(asOf: string, lang: string): string {
	return new Intl.DateTimeFormat(privacyLocale(lang) === 'de' ? 'de-DE' : 'en-US', {
		dateStyle: 'long',
		timeZone: 'UTC',
	}).format(new Date(`${asOf}T00:00:00Z`));
}

/**
 * The line below a template's title, worded like `privacy.asOf` in the app's dictionaries.
 *
 * @param asOf The day the template's facts were checked, `YYYY-MM-DD`.
 * @param lang The language of the page.
 * @returns E.g. `Stand: 12. Dezember 2026` or `As of December 12, 2026`.
 */
export function asOfText(asOf: string, lang: string): string {
	const date = formatAsOf(asOf, lang);
	return privacyLocale(lang) === 'de' ? `Stand: ${date}` : `As of ${date}`;
}
