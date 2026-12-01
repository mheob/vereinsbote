/*
 * Limits and defaults of the date rules (Design 6, 11). Import-free, so browser forms can use them.
 */

/** The contact date fields a rule can follow. */
const DATE_FIELDS = ['birthDate', 'entryDate'] as const;
type DateField = (typeof DATE_FIELDS)[number];

/** The fewest and the most years a rule value, start or step may name. */
const MIN_RULE_YEARS = 1;
const MAX_RULE_YEARS = 150;
/** The most single years one rule may list. */
const MAX_RULE_VALUES = 20;

/** Days back from today that a switched-on rule still catches up; older days count as missed. */
const CATCH_UP_DAYS = 3;
/** Days ahead of today (besides today) the list of coming mails shows. */
const UPCOMING_DAYS = 7;
/** Days before today the dashboard lists „bitte anders gratulieren“ for (Design 10.2). */
const OTHERWISE_PAST_DAYS = 7;
/** Days before today the dashboard lists the members of missed days for (Design 10.2). */
const MISSED_DAYS = 30;

/** The time of day (club clock) a rule sends at unless the user picks one. */
const DEFAULT_SEND_TIME = '08:00';
/** The time of day (club clock) the Sunday preview goes out. */
const PREVIEW_TIME = '08:00';

export {
	CATCH_UP_DAYS,
	DATE_FIELDS,
	DEFAULT_SEND_TIME,
	MAX_RULE_VALUES,
	MAX_RULE_YEARS,
	MIN_RULE_YEARS,
	MISSED_DAYS,
	OTHERWISE_PAST_DAYS,
	PREVIEW_TIME,
	UPCOMING_DAYS,
};
export type { DateField };
