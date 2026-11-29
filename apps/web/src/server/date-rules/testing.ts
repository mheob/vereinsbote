/*
 * Fixtures of the date rule tests: a club whose "Mitglieder" sees the members' birth dates, with a
 * switched-on birthday occasion („ab 30 alle 10 Jahre“), and members by birth date. Test data is
 * invented. For tests only.
 */
import { emptyTemplate } from '@/mail/starters/starters';
import type { TemplateInput } from '@/mail/templates/template-schema';
import { insertContact, setUpClub, userWith } from '@/server/contacts/testing';
import type { Db } from '@/server/db/client';
import { createTestDb } from '@/server/db/test-db';
import { getOccasion } from '@/server/occasions/occasions';
import type { DateRuleInput, OccasionRecord } from '@/server/occasions/occasions';
import { insertOccasion } from '@/server/occasions/testing';
import type { Principal } from '@/server/permissions/principal';
import { loadTemplate } from '@/server/templates/templates';
import { saveTemplate } from '@/server/templates/testing';

/** Birthdays from 30 on, every ten years. */
const BIRTHDAYS: DateRuleInput = {
	field: 'birthDate',
	group: null,
	sendTime: '08:00',
	start: 30,
	step: 10,
	values: [],
};

/** The club day the occasions of the fixtures are switched on since. */
const ACTIVE_SINCE = '2026-01-01';

interface DateRuleClub {
	readonly db: Db;
	readonly admin: Principal;
	readonly membersAreaId: string;
	readonly partnersAreaId: string;
	/** `read` in "Mitglieder". */
	readonly reader: Principal;
	/** The birthday occasion of "Mitglieder" („Geburtstage“). */
	readonly occasion: OccasionRecord;
}

/** How a fixture occasion differs from the switched-on birthdays. */
interface OccasionOptions {
	/** Changes to the rule of `BIRTHDAYS`. */
	readonly rule?: Partial<DateRuleInput>;
	/** Since when it is switched on; null leaves it off. */
	readonly activeSince?: string | null;
}

/** The columns a member of the fixtures may set besides its number. */
type MemberValues = Readonly<{
	birthDate?: string;
	email?: string | null;
	entryDate?: string;
	exitDate?: string;
	firstName?: string;
	lastName?: string;
	groups?: readonly string[];
}>;

/**
 * An occasion with a date rule in an area of the club, read as the club's reader sees it.
 *
 * @param c The club, or its parts without the occasion.
 * @param name The name of the occasion.
 * @param options Changes to the rule, and since when it is switched on.
 * @returns The occasion.
 */
async function dateRuleOccasion(
	c: Omit<DateRuleClub, 'occasion'>,
	name: string,
	options: OccasionOptions = {},
): Promise<OccasionRecord> {
	const activeSince = options.activeSince === undefined ? ACTIVE_SINCE : options.activeSince;
	const id = await insertOccasion(c.db, c.admin, c.membersAreaId, name, {
		dateRule: { ...BIRTHDAYS, ...options.rule },
		...(activeSince === null ? {} : { activeSince }),
	});
	return getOccasion(c.db, c.reader, id);
}

/**
 * A club with the birthday occasion in "Mitglieder" („Geburtstage“), switched on since
 * 2026-01-01 unless the options say otherwise, in a database.
 *
 * @param db The database, migrated and empty.
 * @param options Changes to the rule, and since when it is switched on.
 * @returns The club.
 */
async function setUpDateRuleClubOn(db: Db, options: OccasionOptions = {}): Promise<DateRuleClub> {
	const { admin, membersAreaId, partnersAreaId } = await setUpClub(db);
	const reader = await userWith(db, { [membersAreaId]: 'read' });
	const parts = { admin, db, membersAreaId, partnersAreaId, reader };
	return { ...parts, occasion: await dateRuleOccasion(parts, 'Geburtstage', options) };
}

/**
 * The club of `setUpDateRuleClubOn` in a fresh test database.
 *
 * @param options Changes to the rule, and since when it is switched on.
 * @returns The club.
 */
async function setUpDateRuleClub(options: OccasionOptions = {}): Promise<DateRuleClub> {
	return setUpDateRuleClubOn(await createTestDb(), options);
}

/**
 * A member with an address made from its number (`mitglied-<number>@example.org`).
 *
 * @param db The test database.
 * @param memberNumber The member number; its contact key is `nr:<number>`.
 * @param values Further columns.
 * @returns The id of the member.
 */
async function insertMember(
	db: Db,
	memberNumber: string,
	values: MemberValues = {},
): Promise<string> {
	return insertContact(db, {
		email: `mitglied-${memberNumber}@example.org`,
		kind: 'member',
		memberNumber,
		...values,
		groups: [...(values.groups ?? [])],
	});
}

/**
 * A template whose heading says „Hallo“ and a placeholder without fallback.
 *
 * @param key The placeholder key, e.g. `occasion.years`.
 * @returns The template.
 */
function greetingWith(key: string): TemplateInput {
	return {
		...emptyTemplate({ name: 'Glückwunsch', subject: 'Herzlichen Glückwunsch' }),
		body: {
			blocks: [
				{
					content: [
						{ text: 'Hallo ', type: 'text' },
						{ attrs: { fallback: null, key }, type: 'placeholder' },
					],
					id: 'heading',
					level: 2,
					type: 'heading',
				},
			],
			kind: 'blocks',
			layout: { kind: 'standard' },
		},
	};
}

/**
 * Saves the template of an occasion of the club as its admin, who may edit "Mitglieder".
 *
 * @param c The club.
 * @param input The new template.
 * @param occasion The occasion; the club's birthdays by default.
 */
async function saveOccasionTemplate(
	c: DateRuleClub,
	input: TemplateInput,
	occasion: Readonly<OccasionRecord> = c.occasion,
): Promise<void> {
	const { version } = await loadTemplate(c.db, occasion.templateId);
	await saveTemplate(c.db, c.admin, occasion.templateId, input, version);
}

export {
	ACTIVE_SINCE,
	BIRTHDAYS,
	dateRuleOccasion,
	greetingWith,
	insertMember,
	saveOccasionTemplate,
	setUpDateRuleClub,
	setUpDateRuleClubOn,
};
export type { DateRuleClub, MemberValues, OccasionOptions };
