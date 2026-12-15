/*
 * The coming mails of the occasions with a date rule (Design 9.1): per day of a range, the members
 * `membersOn` finds, without those who want or may get no mail, joined with the logbook, and the
 * mails the logbook planned for a day of the range whose members the rule no longer finds (a
 * changed group or date, ruling R16): they go out unless a person stops them. Each names the member
 * by base fields only and gives the years, never the date of the field. The field is gated per
 * occasion (Design 6.3, ruling R25): the mails of an occasion whose field its area no longer sees
 * are left out and the occasion is named instead, as the step blocks that occasion only; when the
 * area sees the field of none of the occasions, the list names the problem. Without a user for the
 * Sunday preview (`upcomingDetails`, with the contact key and the reason a member is a case
 * without address, for the server only; `upcomingForArea` without them), with `read` in the area
 * for the pages (`upcomingMails`).
 */
import { parseDate } from '@internationalized/date';
import { and, eq, gte, inArray, lt } from 'drizzle-orm';

import { compareCodePoints } from '@/server/compare-code-points';
import { todayInClubZone } from '@/server/contacts/calendar';
import { displayName } from '@/server/contacts/display-name';
import type { Db } from '@/server/db/client';
import { dateRuleMails, outboxEntries } from '@/server/db/schema';
import type { FieldAreas, OccasionRecord } from '@/server/occasions/occasions';
import { areaSeesField, liveDateRuleOccasions } from '@/server/occasions/occasions';
import type { Principal } from '@/server/permissions/principal';
import { assertArea } from '@/server/permissions/principal';

import type { AddressReason } from './address-cases';
import { addressReasonOf } from './address-cases';
import type { Candidate, Decided } from './candidates';
import { loggedMembersOn, membersOn } from './candidates';
import type { DateField } from './limits';
import { UPCOMING_DAYS } from './limits';
import type { NoticeName } from './notice-name';
import { noticeNameOf } from './notice-name';
import { addDays } from './rule';

/**
 * How a coming mail stands: it will go (`coming`), a person stopped it or its wave (`stopped`),
 * the member has no address to send to (`noAddress`, „bitte anders gratulieren“: none or one marked
 * invalid before the wave, or the outbox skipped it or the provider refused the recipient after
 * it), it went out (`sent`), or it ended for another reason and will not come (`notSent`: a
 * failure, an unclear send, another skip; the logbook keeps a second mail of the year away).
 */
type UpcomingState = 'coming' | 'noAddress' | 'notSent' | 'sent' | 'stopped';

/** A coming mail: the member by its display name, the occasion, the day, the years, the state. */
interface UpcomingMail {
	readonly occasionId: string;
	readonly occasionName: string;
	readonly contactId: string;
	/** The display name, from base fields only. */
	readonly name: string;
	readonly day: string;
	/** The year of the day, the year of the logbook. */
	readonly year: number;
	readonly years: number;
	readonly state: UpcomingState;
}

/**
 * A coming mail with what only the server needs (ruling R19): the member's contact key, the key of
 * the logbook and of the Sunday preview's marker, why a `noAddress` member gets no mail („bitte
 * anders gratulieren“, Design 9.4), and what the Sunday preview names the member by (ruling R27:
 * never the address). Never for the browser: the pages get `UpcomingMail`.
 */
interface UpcomingDetail extends UpcomingMail {
	readonly contactKey: string;
	/** Why the member gets no mail; null unless the state is `noAddress`. */
	readonly reason: AddressReason | null;
	/** The member in a notice mail: by name, else by member number. */
	readonly noticeName: NoticeName;
}

/**
 * An occasion whose rule's field its area no longer sees (Design 6.3, ruling R25): its mails are
 * not listed, and the list names it instead. Occasion names are no contact data.
 */
type HiddenOccasion = Readonly<{ id: string; name: string }>;

/**
 * The coming mails of an area or of one occasion (ruling R25): the mails of the covered occasions
 * whose field the area sees, and the covered occasions whose field it no longer sees, by name;
 * when it sees the field of none of them, the field problem instead of a list.
 */
type Upcoming<Mail> =
	| Readonly<{ mails: readonly Mail[]; hidden: readonly HiddenOccasion[] }>
	| Readonly<{ problem: 'field'; hidden: readonly HiddenOccasion[] }>;

/** The covered occasions of a list, split by whether their area sees the field of their rule. */
interface Covered {
	readonly seen: readonly Readonly<OccasionRecord>[];
	readonly hidden: readonly HiddenOccasion[];
}

/** The state of a coming mail and, for `noAddress`, its reason. */
type Standing = Pick<UpcomingDetail, 'reason' | 'state'>;

/** The days from `from` on (`from` included), `days` of them. */
type UpcomingRange = Readonly<{ from: string; days: number }>;

/** What the logbook holds about a member: the row's state and the status of its outbox entry. */
interface Logged {
	readonly state: (typeof dateRuleMails.$inferSelect)['state'];
	/** Why a `noAddress` row has no address; null for the other rows. */
	readonly reason: (typeof dateRuleMails.$inferSelect)['reason'];
	/** Null when the entry is gone. */
	readonly entryStatus: (typeof outboxEntries.$inferSelect)['status'] | null;
	/** The code the entry ended with, if any. */
	readonly entryCode: string | null;
}

/** A member of a day who gets a mail or is a case for „bitte anders gratulieren“. */
interface Found {
	readonly occasion: Readonly<OccasionRecord>;
	readonly day: string;
	readonly candidate: Candidate;
}

/** A mail the logbook planned for a day of the range, as its row records it (ruling R16). */
interface PlannedRow {
	readonly occasion: Readonly<OccasionRecord>;
	readonly contactKey: string;
	/** The occasion's date of the mail, `YYYY-MM-DD`. */
	readonly day: string;
	readonly year: number;
	readonly years: number;
}

/** The planned mails of one occasion and day. */
interface PlannedDay {
	readonly occasion: Readonly<OccasionRecord>;
	readonly day: string;
	readonly rows: readonly PlannedRow[];
}

/** The statuses of an entry whose mail went out; a hard bounce went out as well. */
const SENT_STATUSES: ReadonlySet<Logged['entryStatus']> = new Set(['bounced', 'sent']);
/** The statuses of an entry the outbox has not finished yet. */
const OPEN_STATUSES: ReadonlySet<Logged['entryStatus']> = new Set(['planned', 'sending']);

/**
 * The key of a logbook row: occasion, year and contact key. The contact key comes last, so the
 * key stays unique whatever it holds.
 *
 * @param occasionId The occasion.
 * @param year The year.
 * @param contactKey The member's contact key.
 * @returns The key.
 */
function logbookKey(occasionId: string, year: number, contactKey: string): string {
	return `${occasionId}|${year}|${contactKey}`;
}

/**
 * The days of a range.
 *
 * @param range The first day and the number of days.
 * @returns The days, `YYYY-MM-DD`, in order.
 */
function daysOf(range: UpcomingRange): string[] {
	return Array.from({ length: Math.max(0, range.days) }, (_unused, index) =>
		addDays(range.from, index),
	);
}

/**
 * The days the pages list coming mails for (Design 9.1): the club day of the instant and the
 * `UPCOMING_DAYS` after it.
 *
 * @param now The instant.
 * @returns The range.
 */
function comingDays(now: Date): UpcomingRange {
	return { days: UPCOMING_DAYS + 1, from: todayInClubZone(now) };
}

/**
 * The address reason of a member the day finds without a usable address.
 *
 * @param candidate The member of the day; its decision is `noAddress`.
 * @returns Why: none at all, or one marked invalid.
 */
function dayReason(candidate: Readonly<Pick<Decided, 'reason'>>): AddressReason {
	return candidate.reason === 'invalidEmail' ? 'invalidEmail' : 'noEmail';
}

/**
 * The standing of a member by the decision of the day alone.
 *
 * @param candidate The member of the day.
 * @returns `noAddress` with its reason, or `coming`.
 */
function dayStanding(candidate: Readonly<Pick<Decided, 'decision' | 'reason'>>): Standing {
	return candidate.decision === 'noAddress'
		? { reason: dayReason(candidate), state: 'noAddress' }
		: { reason: null, state: 'coming' };
}

/**
 * The standing of a mail the logbook holds with its entry (ruling R8). An open entry follows the
 * decision of the day (the member may have lost its address since); an ended one tells how it
 * ended, and a gone one sends nothing either.
 *
 * @param candidate The member of the day.
 * @param logged The logbook row of a mail.
 * @returns The state, and the reason of a `noAddress` one.
 */
function mailStanding(candidate: Candidate, logged: Logged): Standing {
	const { entryCode, entryStatus } = logged;
	if (OPEN_STATUSES.has(entryStatus)) return dayStanding(candidate);
	if (entryStatus === 'cancelled') return { reason: null, state: 'stopped' };
	if (SENT_STATUSES.has(entryStatus)) return { reason: null, state: 'sent' };
	const reason = entryStatus === null ? null : addressReasonOf(entryStatus, entryCode);
	return reason === null ? { reason, state: 'notSent' } : { reason, state: 'noAddress' };
}

/**
 * The standing of a coming mail. A row of the logbook decides first (a stop, a case without
 * address, a mail and how its entry stands); without one the decision of the day does.
 *
 * @param candidate The member of the day.
 * @param logged The member's row in the logbook of the year, if any.
 * @returns The state, and the reason of a `noAddress` one.
 */
function standingOf(candidate: Candidate, logged: Logged | undefined): Standing {
	if (logged === undefined) return dayStanding(candidate);
	if (logged.state === 'mail') return mailStanding(candidate, logged);
	if (logged.state === 'stopped') return { reason: null, state: 'stopped' };
	return { reason: logged.reason ?? 'noEmail', state: 'noAddress' };
}

/**
 * The logbook rows of the members found, with the status of their entries.
 *
 * @param db The database.
 * @param found The members found.
 * @returns The rows by `logbookKey`.
 */
async function logbookOf(db: Db, found: readonly Found[]): Promise<Map<string, Logged>> {
	if (found.length === 0) return new Map();
	const occasionIds = new Set(found.map(({ occasion }) => occasion.id));
	const years = new Set(found.map(({ day }) => parseDate(day).year));
	const keys = new Set(found.map(({ candidate }) => candidate.row.contact.contactKey));
	const rows = await db
		.select({
			contactKey: dateRuleMails.contactKey,
			entryCode: outboxEntries.lastErrorCode,
			entryStatus: outboxEntries.status,
			occasionId: dateRuleMails.occasionId,
			reason: dateRuleMails.reason,
			state: dateRuleMails.state,
			year: dateRuleMails.year,
		})
		.from(dateRuleMails)
		.leftJoin(outboxEntries, eq(outboxEntries.id, dateRuleMails.entryId))
		.where(
			and(
				inArray(dateRuleMails.occasionId, [...occasionIds]),
				inArray(dateRuleMails.year, [...years]),
				inArray(dateRuleMails.contactKey, [...keys]),
			),
		);
	return new Map(
		rows.map(({ contactKey, entryCode, entryStatus, occasionId, reason, state, year }) => [
			logbookKey(occasionId, year, contactKey),
			{ entryCode, entryStatus, reason, state },
		]),
	);
}

/**
 * Orders coming mails by day, occasion and name; the ids keep equal names apart.
 *
 * @param a A mail.
 * @param b Another mail.
 * @returns The order.
 */
function byDayOccasionName(a: UpcomingMail, b: UpcomingMail): number {
	return (
		compareCodePoints(a.day, b.day) ||
		compareCodePoints(a.occasionName, b.occasionName) ||
		compareCodePoints(a.occasionId, b.occasionId) ||
		compareCodePoints(a.name, b.name) ||
		compareCodePoints(a.contactId, b.contactId)
	);
}

/**
 * The date fields of occasions.
 *
 * @param occasions The occasions.
 * @returns The fields their rules follow.
 */
function fieldsOf(occasions: readonly Readonly<OccasionRecord>[]): DateField[] {
	const fields = new Set<DateField>();
	for (const { dateRule } of occasions) if (dateRule !== null) fields.add(dateRule.field);
	return [...fields];
}

/**
 * Orders hidden occasions by name; the ids keep equal names apart.
 *
 * @param a An occasion.
 * @param b Another occasion.
 * @returns The order.
 */
function byName(a: HiddenOccasion, b: HiddenOccasion): number {
	return compareCodePoints(a.name, b.name) || compareCodePoints(a.id, b.id);
}

/**
 * The occasions a list covers: the switched-on, live occasions with a date rule of the area, or
 * only the given one, also while it is off; split by whether the area sees the field of each
 * one's rule (ruling R25). Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param occasionId Only this occasion of the area, when given.
 * @param fieldAreas Which areas see each protected member field, when the caller has read them.
 * @returns The occasions whose field the area sees, and the others by name.
 */
// oxlint-disable-next-line max-params -- the area, the occasion and what the caller has read
async function coveredOccasions(
	db: Db,
	areaId: string,
	occasionId: string | undefined,
	fieldAreas: FieldAreas | undefined,
): Promise<Covered> {
	const live = await liveDateRuleOccasions(db, areaId, occasionId);
	const covered = live.filter(
		(occasion) => occasionId !== undefined || occasion.activeSince !== null,
	);
	const fields = fieldsOf(covered);
	const sight = await Promise.all(
		fields.map(
			async (field) => [field, await areaSeesField(db, areaId, field, fieldAreas)] as const,
		),
	);
	const seenFields = new Set(sight.flatMap(([field, sees]) => (sees ? [field] : [])));
	const isSeen = ({ dateRule }: Readonly<OccasionRecord>): boolean =>
		dateRule !== null && seenFields.has(dateRule.field);
	return {
		hidden: covered
			.filter((occasion) => !isSeen(occasion))
			.map(({ id, name }) => ({ id, name }))
			.toSorted(byName),
		seen: covered.filter((occasion) => isSeen(occasion)),
	};
}

/**
 * The members of the days who get a mail or are a case for „bitte anders gratulieren“.
 *
 * @param db The database.
 * @param covered The occasions.
 * @param range The days.
 * @returns The members found, per occasion and day.
 */
async function membersOfRange(
	db: Db,
	covered: readonly Readonly<OccasionRecord>[],
	range: UpcomingRange,
): Promise<Found[]> {
	const found: Found[] = [];
	for (const occasion of covered) {
		for (const day of daysOf(range)) {
			// oxlint-disable-next-line no-await-in-loop -- one short query per occasion and day, one after another, so the list takes one connection of the pool
			const candidates = await membersOn(db, occasion, day);
			for (const candidate of candidates) {
				if (candidate.decision !== 'excluded') found.push({ candidate, day, occasion });
			}
		}
	}
	return found;
}

/**
 * A member found as a coming mail.
 *
 * @param found The member, its occasion and its day.
 * @param logbook The logbook rows by `logbookKey`.
 * @returns The mail, with base fields, the years, the contact key, the reason and the notice name
 *   only.
 */
function toDetail(found: Found, logbook: ReadonlyMap<string, Logged>): UpcomingDetail {
	const { candidate, day, occasion } = found;
	const { contact } = candidate.row;
	const year = parseDate(day).year;
	const logged = logbook.get(logbookKey(occasion.id, year, contact.contactKey));
	return {
		contactId: contact.id,
		contactKey: contact.contactKey,
		day,
		name: displayName(contact).primary,
		noticeName: noticeNameOf(contact),
		occasionId: occasion.id,
		occasionName: occasion.name,
		...standingOf(candidate, logged),
		year,
		years: candidate.years,
	};
}

/**
 * The mails the logbook planned for the days of a range: rows of a mail whose entry waits in the
 * outbox as planned.
 *
 * @param db The database.
 * @param covered The occasions.
 * @param range The days.
 * @returns The rows, in no particular order.
 */
async function plannedRows(
	db: Db,
	covered: readonly Readonly<OccasionRecord>[],
	range: UpcomingRange,
): Promise<PlannedRow[]> {
	if (covered.length === 0) return [];
	const byId = new Map(covered.map((occasion) => [occasion.id, occasion]));
	const occasionIds = [...byId.keys()];
	const end = addDays(range.from, range.days);
	const rows = await db
		.select({
			contactKey: dateRuleMails.contactKey,
			day: dateRuleMails.occasionDate,
			occasionId: dateRuleMails.occasionId,
			year: dateRuleMails.year,
			years: dateRuleMails.years,
		})
		.from(dateRuleMails)
		.innerJoin(outboxEntries, eq(outboxEntries.id, dateRuleMails.entryId))
		.where(
			and(
				inArray(dateRuleMails.occasionId, occasionIds),
				eq(dateRuleMails.state, 'mail'),
				eq(outboxEntries.status, 'planned'),
				gte(dateRuleMails.occasionDate, range.from),
				lt(dateRuleMails.occasionDate, end),
			),
		);
	return rows.flatMap(({ occasionId, ...row }) => {
		const occasion = byId.get(occasionId);
		return occasion === undefined ? [] : [{ ...row, occasion }];
	});
}

/**
 * The key of the logbook row a member found on a day would have.
 *
 * @param found The member, its occasion and its day.
 * @returns The key.
 */
function foundKey(found: Found): string {
	const { candidate, day, occasion } = found;
	return logbookKey(occasion.id, parseDate(day).year, candidate.row.contact.contactKey);
}

/**
 * The planned mails whose members the days did not find, by occasion and day.
 *
 * @param rows The planned mails.
 * @param found The members the days found.
 * @returns One group per occasion and day.
 */
function unfoundByDay(rows: readonly PlannedRow[], found: readonly Found[]): PlannedDay[] {
	const seen = new Set(found.map((one) => foundKey(one)));
	const byDay = new Map<string, PlannedDay>();
	for (const row of rows) {
		const key = `${row.occasion.id}|${row.day}`;
		const group = byDay.get(key) ?? { day: row.day, occasion: row.occasion, rows: [] };
		if (!seen.has(logbookKey(row.occasion.id, row.year, row.contactKey))) {
			byDay.set(key, { ...group, rows: [...group.rows, row] });
		}
	}
	return [...byDay.values()];
}

/**
 * A planned mail as a coming mail: the member by its current base fields, the day and the years of
 * the logbook, the state by the decision of its day (ruling R8: an open entry follows it).
 *
 * @param planned The logbook row.
 * @param member The member with its marks and the decision of the day.
 * @returns The mail.
 */
function plannedDetail(planned: PlannedRow, member: Decided): UpcomingDetail {
	const { contact } = member.row;
	return {
		contactId: contact.id,
		contactKey: planned.contactKey,
		day: planned.day,
		name: displayName(contact).primary,
		noticeName: noticeNameOf(contact),
		occasionId: planned.occasion.id,
		occasionName: planned.occasion.name,
		...dayStanding(member),
		year: planned.year,
		years: planned.years,
	};
}

/**
 * The planned mails of one occasion and day as coming mails. A member who may get no mail now
 * (the outbox will skip it) or is gone is left out, as `membersOfRange` leaves such members out.
 *
 * @param db The database.
 * @param planned The occasion, the day and the logbook rows.
 * @returns The mails, in the order of the rows.
 */
async function plannedDetailsOf(db: Db, planned: PlannedDay): Promise<UpcomingDetail[]> {
	const { day, occasion, rows } = planned;
	const contactKeys = rows.map(({ contactKey }) => contactKey);
	const members = await loggedMembersOn(db, occasion, { contactKeys, day });
	const byKey = new Map(members.map((member) => [member.row.contact.contactKey, member]));
	return rows.flatMap((row) => {
		const member = byKey.get(row.contactKey);
		return member === undefined || member.decision === 'excluded'
			? []
			: [plannedDetail(row, member)];
	});
}

/**
 * The planned mails of the range whose members the days did not find (ruling R16): the rule no
 * longer names them after a change of their group or date, yet their mails go out.
 *
 * @param db The database.
 * @param covered The occasions.
 * @param range The days.
 * @param found The members the days found.
 * @returns The mails, in no particular order.
 */
// oxlint-disable-next-line max-params -- the parts of `upcomingDetails` this adds to
async function plannedDetails(
	db: Db,
	covered: readonly Readonly<OccasionRecord>[],
	range: UpcomingRange,
	found: readonly Found[],
): Promise<UpcomingDetail[]> {
	const details: UpcomingDetail[] = [];
	for (const planned of unfoundByDay(await plannedRows(db, covered, range), found)) {
		// oxlint-disable-next-line no-await-in-loop -- one short query per occasion and day, one after another
		details.push(...(await plannedDetailsOf(db, planned)));
	}
	return details;
}

/**
 * A coming mail without what only the server needs.
 *
 * @param detail The mail with its contact key, reason and notice name.
 * @returns The mail as the pages get it.
 */
function toUpcoming(detail: UpcomingDetail): UpcomingMail {
	const { contactKey: _contactKey, noticeName: _noticeName, reason: _reason, ...mail } = detail;
	return mail;
}

/**
 * The coming mails of an area with what only the server needs (the Sunday preview, the dashboard):
 * for every switched-on, live occasion with a date rule of the area, or only the given one (also
 * while it is off), whose field the area sees, and every day of the range, the members of the day
 * who get a mail or are a case for „bitte anders gratulieren“, with their state from the logbook,
 * their contact key and the reason of a case without address; and the mails the logbook planned
 * for a day of the range whose members the rule no longer finds (ruling R16), with the day and the
 * years of the logbook. The occasions whose field the area no longer sees are named instead of
 * their mails (ruling R25). Never for the browser. Runs queries in parallel: never inside a
 * transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param range The days.
 * @param occasionId Only this occasion of the area, when given.
 * @param fieldAreas Which areas see each protected member field (`getFieldAreas`), when the caller
 *   has read them already.
 * @returns The mails by day, occasion and name, and the hidden occasions by name; the field
 *   problem instead of the mails when the area sees the field of none of the occasions.
 */
// oxlint-disable-next-line max-params -- the parameters of `upcomingForArea` and the field areas
async function upcomingDetails(
	db: Db,
	areaId: string,
	range: UpcomingRange,
	occasionId?: string,
	fieldAreas?: FieldAreas,
): Promise<Upcoming<UpcomingDetail>> {
	const { hidden, seen } = await coveredOccasions(db, areaId, occasionId, fieldAreas);
	if (seen.length === 0 && hidden.length > 0) return { hidden, problem: 'field' };
	const found = await membersOfRange(db, seen, range);
	const logbook = await logbookOf(db, found);
	const planned = await plannedDetails(db, seen, range, found);
	const details = [...found.map((one) => toDetail(one, logbook)), ...planned];
	return { hidden, mails: details.toSorted(byDayOccasionName) };
}

/**
 * The coming mails of an area, without a user: what `upcomingDetails` gives, without the contact
 * key, the reason and the notice name. Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param range The days.
 * @param occasionId Only this occasion of the area, when given.
 * @returns The mails by day, occasion and name, and the hidden occasions by name; the field
 *   problem instead of the mails when the area sees the field of none of the occasions.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function upcomingForArea(
	db: Db,
	areaId: string,
	range: UpcomingRange,
	occasionId?: string,
): Promise<Upcoming<UpcomingMail>> {
	const details = await upcomingDetails(db, areaId, range, occasionId);
	if ('problem' in details) return details;
	return { hidden: details.hidden, mails: details.mails.map((detail) => toUpcoming(detail)) };
}

/**
 * The coming mails of an area for a user with `read` in it (the occasion page, the dashboard).
 * Names come from base fields, which `read` in any area shows; the years only from a field the
 * area sees (ruling R25). Never inside a transaction.
 *
 * @param db The database.
 * @param actor Who asks; needs `read` in the area.
 * @param areaId The area.
 * @param range The days.
 * @param occasionId Only this occasion of the area, when given.
 * @returns What `upcomingForArea` gives.
 * @throws {ForbiddenError} Without `read` in the area.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function upcomingMails(
	db: Db,
	actor: Principal,
	areaId: string,
	range: UpcomingRange,
	occasionId?: string,
): Promise<Upcoming<UpcomingMail>> {
	assertArea(actor, areaId, 'read');
	return upcomingForArea(db, areaId, range, occasionId);
}

export { comingDays, toUpcoming, upcomingDetails, upcomingForArea, upcomingMails };
export type {
	HiddenOccasion,
	Upcoming,
	UpcomingDetail,
	UpcomingMail,
	UpcomingRange,
	UpcomingState,
};
