/*
 * The values of the occasion placeholders (`occasion.years`, `occasion.date`) of an automatic
 * mail (Design 10). Browser-safe: the editor's preview uses the sample values, the step the real
 * ones. The date is a calendar date, formatted in German whatever the language of the page.
 */
import { intlLocale } from '@/i18n/locale';
import { OCCASION_DATE_KEY, OCCASION_YEARS_KEY } from '@/mail/placeholders/registry';

/** The years the editor's preview shows. */
const SAMPLE_OCCASION_YEARS = 40;
/** The day the editor's preview shows (`YYYY-MM-DD`). */
const SAMPLE_OCCASION_DAY = '2027-03-12';

const LONG_DATE = new Intl.DateTimeFormat(intlLocale('de'), {
	dateStyle: 'long',
	timeZone: 'UTC',
});

/**
 * A calendar date as a long German date, the format of every date value of a mail (the occasion's,
 * the invoice's).
 *
 * @param day The date (`YYYY-MM-DD`).
 * @returns The date as „12. März 2027“, without a shift by the time zone.
 */
function longGermanDate(day: string): string {
	return LONG_DATE.format(new Date(`${day}T00:00:00Z`));
}

/**
 * The values of the occasion placeholders.
 *
 * @param years The years (the age, the years of membership).
 * @param day The date of the occasion (`YYYY-MM-DD`).
 * @returns The values by placeholder key; the date reads „12. März 2027“.
 */
function occasionValues(years: number, day: string): Map<string, string> {
	return new Map([
		[OCCASION_YEARS_KEY, String(years)],
		[OCCASION_DATE_KEY, longGermanDate(day)],
	]);
}

export { longGermanDate, occasionValues, SAMPLE_OCCASION_DAY, SAMPLE_OCCASION_YEARS };
