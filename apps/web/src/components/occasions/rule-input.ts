/*
 * What the occasion form holds for a date rule and how it becomes the rule the server takes.
 * Pure and browser-safe; the checks name the error the field shows before anything is sent, while
 * `checkRule` on the server stays the authority.
 */

import type { Time } from '@internationalized/date';
import { parseTime } from '@internationalized/date';

import type { DateField } from '@/server/date-rules/limits';
import {
	DEFAULT_SEND_TIME,
	MAX_RULE_VALUES,
	MAX_RULE_YEARS,
	MIN_RULE_YEARS,
} from '@/server/date-rules/limits';
import type { DateRuleInput, OccasionDateRule } from '@/server/occasions/occasions';

/** The rule as the form holds it: the numbers as typed, the values as text, the time as a value. */
interface DateRuleDraft {
	readonly field: DateField;
	/** The first years of the series; null while the field is empty. */
	readonly start: number | null;
	/** The years between two mails of the series; null while the field is empty. */
	readonly step: number | null;
	/** The single values, separated by commas. */
	readonly valuesText: string;
	/** The time of day on the club's clock; null while the field is incomplete. */
	readonly sendTime: Time | null;
	/** Only the members of this group; null for every member. */
	readonly group: string | null;
}

/** Why the single values cannot be read. */
type ValuesProblem = 'invalid' | 'tooMany';

/** The rule as the server function takes it. */
type DateRuleRequest = Readonly<Omit<DateRuleInput, 'values'> & { values: number[] }>;

/** The single values, sorted and without duplicates, or why they cannot be read. */
type ParsedValues =
	| Readonly<{ ok: true; values: number[] }>
	| Readonly<{ ok: false; problem: ValuesProblem }>;

/** A part of the values text that is a whole number: digits only. */
const DIGITS = /^\d+$/u;
/** The key of „every member“ in the group choice; a group's key carries a prefix. */
const ALL_MEMBERS_KEY = 'all';
const GROUP_KEY_PREFIX = 'group:';
/** Digits of the hour and the minute in `HH:MM`. */
const CLOCK_DIGITS = 2;

/**
 * An hour or a minute with two digits.
 *
 * @param value The number.
 * @returns E.g. `08`.
 */
function twoDigits(value: number): string {
	return String(value).padStart(CLOCK_DIGITS, '0');
}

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
 * Reads the single values: whole numbers from 1 to 150, separated by commas, at most 20 after
 * duplicates are merged. Spaces and empty parts are ignored.
 *
 * @param text The text of the field.
 * @returns The values, or why they cannot be read.
 */
function parseRuleValues(text: string): ParsedValues {
	const parts = text
		.split(',')
		.map((part) => part.trim())
		.filter((part) => part !== '');
	if (!parts.every((part) => DIGITS.test(part))) return { ok: false, problem: 'invalid' };
	const numbers = parts.map(Number);
	if (!numbers.every((value) => isRuleYears(value))) return { ok: false, problem: 'invalid' };
	const values = [...new Set(numbers)].toSorted((a, b) => a - b);
	if (values.length > MAX_RULE_VALUES) return { ok: false, problem: 'tooMany' };
	return { ok: true, values };
}

/**
 * The error at the start or the step of the series: both are set or both are empty, each a
 * whole number from 1 to 150.
 *
 * @param value The field's number; null while it is empty.
 * @param partner The other field's number; null while it is empty.
 * @returns `missing` when only the other one is set, `range` for a bad number, else null.
 */
function seriesProblem(value: number | null, partner: number | null): 'missing' | 'range' | null {
	if (value === null) return partner === null ? null : 'missing';
	return isRuleYears(value) ? null : 'range';
}

/**
 * The error at the single values: a text that cannot be read, or neither a value nor a start.
 *
 * @param text The text of the field.
 * @param start The start of the series; null while it is empty.
 * @returns The problem, or null.
 */
function valuesProblem(text: string, start: number | null): ValuesProblem | 'missing' | null {
	const parsed = parseRuleValues(text);
	if (!parsed.ok) return parsed.problem;
	return parsed.values.length === 0 && start === null ? 'missing' : null;
}

/**
 * The number of a number field: React Aria gives NaN while it is empty.
 *
 * @param value The field's value.
 * @returns The number, or null for an empty field.
 */
function yearsOf(value: number): number | null {
	return Number.isNaN(value) ? null : value;
}

/**
 * A time of day, `HH:MM`, as the time field's value.
 *
 * @param text The time.
 * @returns The value; the default time for a text that is no time.
 */
function timeOf(text: string): Time {
	try {
		return parseTime(text);
	} catch {
		return parseTime(DEFAULT_SEND_TIME);
	}
}

/**
 * The time field's value as `HH:MM`.
 *
 * @param time The value.
 * @returns The time.
 */
function clockText(time: Readonly<Time>): string {
	return `${twoDigits(time.hour)}:${twoDigits(time.minute)}`;
}

/**
 * What the form starts with: a stored rule, or for a new one the birthday at 08:00 for every
 * member.
 *
 * @param rule The stored rule, or null.
 * @returns The draft.
 */
function draftOf(rule: Readonly<OccasionDateRule> | null): DateRuleDraft {
	return {
		field: rule?.field ?? 'birthDate',
		group: rule?.group ?? null,
		sendTime: timeOf(rule?.sendTime ?? DEFAULT_SEND_TIME),
		start: rule?.start ?? null,
		step: rule?.step ?? null,
		valuesText: rule?.values.join(', ') ?? '',
	};
}

/**
 * The rule as the server takes it.
 *
 * @param draft What the form holds.
 * @returns The rule, or null when the values cannot be read or the time is incomplete.
 */
function inputOf(draft: Readonly<DateRuleDraft>): DateRuleRequest | null {
	const parsed = parseRuleValues(draft.valuesText);
	if (!parsed.ok || draft.sendTime === null) return null;
	return {
		field: draft.field,
		group: draft.group,
		sendTime: clockText(draft.sendTime),
		start: draft.start,
		step: draft.step,
		values: parsed.values,
	};
}

/**
 * The groups to offer: those of the members and a stored group that no member has any more, so
 * that a save keeps it.
 *
 * @param groups The groups of the members, in order.
 * @param stored The group of the stored rule, or null.
 * @returns The groups.
 */
function groupChoices(groups: readonly string[], stored: string | null): string[] {
	return stored === null || groups.includes(stored) ? [...groups] : [...groups, stored];
}

/**
 * The key of a group in the choice.
 *
 * @param group The group, or null for every member.
 * @returns The key.
 */
function groupKey(group: string | null): string {
	return group === null ? ALL_MEMBERS_KEY : `${GROUP_KEY_PREFIX}${group}`;
}

/**
 * The group of a key in the choice.
 *
 * @param key The key.
 * @returns The group, or null for every member.
 */
function groupOfKey(key: string): string | null {
	return key.startsWith(GROUP_KEY_PREFIX) ? key.slice(GROUP_KEY_PREFIX.length) : null;
}

export {
	draftOf,
	groupChoices,
	groupKey,
	groupOfKey,
	inputOf,
	parseRuleValues,
	seriesProblem,
	valuesProblem,
	yearsOf,
};
export type { DateRuleDraft, DateRuleRequest };
