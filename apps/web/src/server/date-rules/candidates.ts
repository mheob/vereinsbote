/*
 * The members of a day (Design 6.2, 8.1, 9.1): who gets a mail of an occasion with a date rule on
 * a day, with the marks of the waves and the decision. The tick step, the Sunday preview and the
 * dashboard all ask this one function, and stopping asks `memberOn`, the same query for one contact,
 * so they agree with each other and with the wave preparer, which checks every mail again by the
 * same marks and reasons (`exclusionOf`). A mail the logbook planned already stays the member's
 * also when the rule no longer finds it (ruling R16): `loggedMembersOn` decides about its member
 * by the same marks, without the rule's conditions.
 *
 * The month and day of the field are filtered in SQL; the years and the rule are checked on the
 * rows (`anniversaryOn`, `ruleMatches`). The exit date counts as on the day: a member whose exit
 * date has come by the day gets no mail of that day.
 */

import type { SQL } from 'drizzle-orm';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { filterConditions } from '@/server/contacts/filters';
import type { Db } from '@/server/db/client';
import type { ContactRecord } from '@/server/db/schema';
import { contacts } from '@/server/db/schema';
import type { OccasionDateRule, OccasionRecord } from '@/server/occasions/occasions';
import type { ExclusionReason, SelectedRow } from '@/server/waves/recipients';
import { exclusionOf, rowsWithMarks } from '@/server/waves/recipients';

import type { DateField } from './limits';
import { anniversaryOn, monthDaysOf, ruleMatches } from './rule';

/**
 * What becomes of a member on the day: a mail, „bitte anders gratulieren“ (no address or one
 * marked invalid), or nothing (a suppression, a reached exit date, an opt-out of the occasion or
 * of its area: the member wants or may get no mail).
 */
type Decision = 'excluded' | 'mail' | 'noAddress';

/** A member whose anniversary the rule names on the day. */
interface Candidate {
	/** The member's row with its marks; the server's only, never for the browser. */
	readonly row: SelectedRow;
	readonly years: number;
	readonly decision: Decision;
	/**
	 * Why the member gets no mail: for `excluded` the first reason besides the address (in the order
	 * of `exclusionOf`), for `noAddress` the address reason, null for `mail`.
	 */
	readonly reason: ExclusionReason | null;
}

/** A member with its marks and the decision of a day, without the years of a rule. */
type Decided = Pick<Candidate, 'decision' | 'reason' | 'row'>;

/** The marks `exclusionOf` reads, without the contact. */
type Marks = Omit<SelectedRow, 'contact'>;

/** The column of each date field a rule can follow. */
const FIELD_COLUMNS = {
	birthDate: contacts.birthDate,
	entryDate: contacts.entryDate,
} as const satisfies Record<DateField, unknown>;

/** The reasons that concern only the address: with a good one the member would get the mail. */
const ADDRESS_REASONS: ReadonlySet<ExclusionReason> = new Set(['invalidEmail', 'noEmail']);

/** Stands for a good address when `decide` asks whether the address is the only reason. */
const GOOD_ADDRESS = 'good-address';

/**
 * The decision for a member on the day. `exclusionOf` names a missing or invalid address before an
 * exit or an opt-out; a member who may get no mail anyway is no case for „bitte anders
 * gratulieren“ (Design 8.1 asks first), so an address reason counts only when the member would get
 * the mail with a good address.
 *
 * @param contact The member's address and exit date.
 * @param marks Its suppression, the mark of its address and its opt-outs.
 * @param day The day; the exit date counts as on it.
 * @returns The decision and its reason.
 */
function decide(
	contact: Readonly<Pick<ContactRecord, 'email' | 'exitDate'>>,
	marks: Marks,
	day: string,
): Pick<Candidate, 'decision' | 'reason'> {
	const reason = exclusionOf(contact, marks, day);
	if (reason === null) return { decision: 'mail', reason };
	if (!ADDRESS_REASONS.has(reason)) return { decision: 'excluded', reason };
	const withGoodAddress = exclusionOf(
		{ email: GOOD_ADDRESS, exitDate: contact.exitDate },
		{ ...marks, invalidEmail: false },
		day,
	);
	return withGoodAddress === null
		? { decision: 'noAddress', reason }
		: { decision: 'excluded', reason: withGoodAddress };
}

/**
 * The date rule of an occasion that must have one.
 *
 * @param occasion The occasion.
 * @returns Its rule.
 * @throws {TypeError} For an occasion without a date rule: a programming error.
 */
function ruleOf(occasion: Readonly<OccasionRecord>): OccasionDateRule {
	const rule = occasion.dateRule;
	if (rule === null) throw new TypeError('Only an occasion with a date rule has members of a day.');
	return rule;
}

/**
 * Which contacts are members of a day: members only, whose field has the day's month and day (and
 * on February 28 of a common year February 29), of the rule's group when it has one.
 *
 * @param rule The occasion's rule.
 * @param day The day, `YYYY-MM-DD`.
 * @returns The condition on `contacts`.
 */
function membersOfDay(rule: Readonly<OccasionDateRule>, day: string): SQL | undefined {
	const column = FIELD_COLUMNS[rule.field];
	return and(
		eq(contacts.kind, 'member'),
		inArray(sql<string>`to_char(${column}, 'MM-DD')`, [...monthDaysOf(day)]),
		...filterConditions(rule.group === null ? {} : { group: rule.group }, day),
	);
}

/**
 * A member of a day as a candidate, when the rule names its years.
 *
 * @param row The member with its marks.
 * @param rule The occasion's rule.
 * @param day The day, `YYYY-MM-DD`.
 * @returns The candidate, or null when the day is no anniversary the rule names.
 */
function candidateOf(
	row: SelectedRow,
	rule: Readonly<OccasionDateRule>,
	day: string,
): Candidate | null {
	const { contact, ...marks } = row;
	const fieldDate = contact[rule.field];
	const years = fieldDate === null ? null : anniversaryOn(fieldDate, day);
	if (years === null || !ruleMatches(rule, years)) return null;
	return { row, years, ...decide(contact, marks, day) };
}

/**
 * The members whose anniversary the occasion's rule names on a day (Design 6.2): members only, of
 * the occasion's group when it has one, whose field has the day's month and day (February 29 on
 * February 28 in a common year) and whose years the rule names; each with its marks, its years
 * and the decision. The logbook is not read: stopped and done members are the caller's. One
 * query, in no particular order; it may run inside a transaction.
 *
 * @param db The database or a transaction.
 * @param occasion The occasion; it must have a date rule.
 * @param day The day, `YYYY-MM-DD`.
 * @returns The members of the day.
 * @throws {TypeError} For an occasion without a date rule: a programming error.
 */
async function membersOn(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	day: string,
): Promise<Candidate[]> {
	const rule = ruleOf(occasion);
	const rows = await rowsWithMarks(db, occasion, membersOfDay(rule, day));
	return rows.map((row) => candidateOf(row, rule, day)).filter((candidate) => candidate !== null);
}

/**
 * One contact as `membersOn` finds it on a day, with the same conditions and decision, in one
 * query for that contact only (stopping a mail asks whether a member is due). It may run inside a
 * transaction.
 *
 * @param db The database or a transaction.
 * @param occasion The occasion; it must have a date rule.
 * @param member The contact and the day, `YYYY-MM-DD`.
 * @returns The candidate, or null when `membersOn` would not find the contact on the day.
 * @throws {TypeError} For an occasion without a date rule: a programming error.
 */
async function memberOn(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	member: Readonly<{ contactId: string; day: string }>,
): Promise<Candidate | null> {
	const { contactId, day } = member;
	const rule = ruleOf(occasion);
	const [row] = await rowsWithMarks(
		db,
		occasion,
		and(eq(contacts.id, contactId), membersOfDay(rule, day)),
	);
	return row === undefined ? null : candidateOf(row, rule, day);
}

/**
 * Members by contact key with their marks and the decision of a day, without the rule's conditions
 * (its field, its years, its group): for the mails the logbook planned already, whose members
 * `membersOn` may no longer find after a change of their group or their date (ruling R16). Such a
 * mail still goes out, and the wave preparer checks it again by the same marks. One query; it may
 * run inside a transaction.
 *
 * @param db The database or a transaction.
 * @param occasion The occasion: its id and its area.
 * @param logged The members' contact keys and the day of their mails, `YYYY-MM-DD`.
 * @returns The members that still exist, in no particular order.
 */
async function loggedMembersOn(
	db: Db,
	occasion: Readonly<Pick<OccasionRecord, 'areaId' | 'id'>>,
	logged: Readonly<{ contactKeys: readonly string[]; day: string }>,
): Promise<Decided[]> {
	const { contactKeys, day } = logged;
	if (contactKeys.length === 0) return [];
	const rows = await rowsWithMarks(
		db,
		occasion,
		and(eq(contacts.kind, 'member'), inArray(contacts.contactKey, [...contactKeys])),
	);
	return rows.map((row) => {
		const { contact, ...marks } = row;
		const { decision, reason } = decide(contact, marks, day);
		return { decision, reason, row };
	});
}

export { loggedMembersOn, memberOn, membersOn };
export type { Candidate, Decided, Decision };
