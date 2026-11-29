/*
 * The date rule of an occasion (Design 6): which anniversaries of a contact's date field trigger a
 * mail. Pure, browser-safe, on calendar dates (`YYYY-MM-DD`); calendar arithmetic goes through
 * `@internationalized/date`, never through `Date` in local time.
 */
import { CalendarDate, parseDate } from '@internationalized/date';

import { DATE_FIELDS, MAX_RULE_VALUES, MAX_RULE_YEARS, MIN_RULE_YEARS } from './limits';
import type { DateField } from './limits';

/** A checked date rule. */
interface DateRule {
	readonly field: DateField;
	readonly start: number | null;
	readonly step: number | null;
	readonly values: readonly number[];
}

/** A rule as a form or a request hands it over, not yet checked. */
type RuleInput = Readonly<{
	field: string;
	start: number | null;
	step: number | null;
	values: readonly number[];
}>;

/** February, and the leap day in it. */
const FEBRUARY = 2;
const LEAP_DAY = 29;
const DAY_BEFORE_LEAP_DAY = 28;
/** Years to look ahead for the next anniversary: this year and the next always hold one. */
const NEXT_YEAR_OFFSET = 1;

/**
 * Whether a number is a whole number of years a rule may name.
 *
 * @param value The number.
 * @returns True within 1 to 150.
 */
function isRuleYears(value: number): boolean {
	return Number.isInteger(value) && value >= MIN_RULE_YEARS && value <= MAX_RULE_YEARS;
}

/**
 * Checks a rule: a known field, start and step both set or both empty (each 1 to 150), at most 20
 * single values (each 1 to 150), and a start or a value at least.
 *
 * @param input The rule as given.
 * @returns The rule with its values sorted and without duplicates, or null when it is invalid.
 */
function checkRule(input: RuleInput): DateRule | null {
	const field = DATE_FIELDS.find((candidate) => candidate === input.field);
	if (field === undefined) return null;
	const { start, step } = input;
	if ((start === null) !== (step === null)) return null;
	if (start !== null && step !== null && !(isRuleYears(start) && isRuleYears(step))) return null;
	if (input.values.length > MAX_RULE_VALUES || !input.values.every(isRuleYears)) return null;
	const values = [...new Set(input.values)].toSorted((a, b) => a - b);
	if (start === null && values.length === 0) return null;
	return { field, start, step, values };
}

/**
 * Adds days to a calendar date.
 *
 * @param day The date, `YYYY-MM-DD`.
 * @param days The days to add, negative to go back.
 * @returns The date, `YYYY-MM-DD`.
 */
function addDays(day: string, days: number): string {
	return parseDate(day).add({ days }).toString();
}

/**
 * Whether a year has a February 29.
 *
 * @param year The year.
 * @returns True in a leap year.
 */
function hasLeapDay(year: number): boolean {
	const february = new CalendarDate(year, FEBRUARY, 1);
	return february.calendar.getDaysInMonth(february) === LEAP_DAY;
}

/**
 * The day an anniversary falls on in a year: a leap day moves to February 28 in a common year.
 *
 * @param month The month of the field date.
 * @param dayOfMonth The day of the month of the field date.
 * @param year The year.
 * @returns The date in that year.
 */
function anniversaryIn(month: number, dayOfMonth: number, year: number): CalendarDate {
	const moved = month === FEBRUARY && dayOfMonth === LEAP_DAY && !hasLeapDay(year);
	return new CalendarDate(year, month, moved ? DAY_BEFORE_LEAP_DAY : dayOfMonth);
}

/**
 * The years a field date has on a day, when the day is its anniversary. February 29 counts on
 * February 28 in a common year.
 *
 * @param fieldDate The contact's date, `YYYY-MM-DD`.
 * @param day The day to test, `YYYY-MM-DD`.
 * @returns The years (at least 1) on an anniversary, otherwise null.
 */
function anniversaryOn(fieldDate: string, day: string): number | null {
	const origin = parseDate(fieldDate);
	const target = parseDate(day);
	const years = target.year - origin.year;
	if (years < 1) return null;
	return anniversaryIn(origin.month, origin.day, target.year).compare(target) === 0 ? years : null;
}

/**
 * Whether a rule fires for a number of years: a listed value, or the start and every step after it.
 *
 * @param rule The rule's start, step and values.
 * @param years The years of the anniversary.
 * @returns True when the rule matches.
 */
function ruleMatches(rule: Pick<DateRule, 'start' | 'step' | 'values'>, years: number): boolean {
	if (rule.values.includes(years)) return true;
	return (
		rule.start !== null &&
		rule.step !== null &&
		years >= rule.start &&
		(years - rule.start) % rule.step === 0
	);
}

/**
 * The `MM-DD` values whose date fields have their anniversary on a day: the day itself and, on
 * February 28 of a common year, also February 29.
 *
 * @param day The day, `YYYY-MM-DD`.
 * @returns The `MM-DD` values.
 */
function monthDaysOf(day: string): readonly string[] {
	const date = parseDate(day);
	const monthDay = day.slice(day.indexOf('-') + 1);
	const leapDayMoves =
		date.month === FEBRUARY && date.day === DAY_BEFORE_LEAP_DAY && !hasLeapDay(date.year);
	return leapDayMoves ? [monthDay, '02-29'] : [monthDay];
}

/**
 * The next anniversary of a field date from today on (today counts), for the preview.
 *
 * @param fieldDate The contact's date, `YYYY-MM-DD`.
 * @param today Today, `YYYY-MM-DD`.
 * @returns The day and its years, or null when none is found.
 */
function nextAnniversary(fieldDate: string, today: string): { day: string; years: number } | null {
	const origin = parseDate(fieldDate);
	const now = parseDate(today);
	const firstYear = Math.max(now.year, origin.year + 1);
	for (let year = firstYear; year <= firstYear + NEXT_YEAR_OFFSET; year += 1) {
		const candidate = anniversaryIn(origin.month, origin.day, year);
		if (candidate.compare(now) >= 0)
			return { day: candidate.toString(), years: year - origin.year };
	}
	return null;
}

export { addDays, anniversaryOn, checkRule, monthDaysOf, nextAnniversary, ruleMatches };
export type { DateRule, RuleInput };
