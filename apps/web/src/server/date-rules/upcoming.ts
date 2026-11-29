/*
 * The coming mails of the occasions with a date rule (Design 9.1): per day of a range, the members
 * `membersOn` finds, without those who want or may get no mail, joined with the logbook. Each names
 * the member by base fields only and gives the years, never the date of the field; an area that no
 * longer sees the field gets no list at all (Design 6.3). Without a user for the Sunday preview
 * (`upcomingForArea`), with `read` in the area for the pages (`upcomingMails`).
 */
import { parseDate } from '@internationalized/date';
import { and, eq, inArray } from 'drizzle-orm';

import { compareCodePoints } from '@/server/compare-code-points';
import { todayInClubZone } from '@/server/contacts/calendar';
import { displayName } from '@/server/contacts/display-name';
import type { Db } from '@/server/db/client';
import { dateRuleMails, outboxEntries } from '@/server/db/schema';
import { areaSeesField, liveDateRuleOccasions } from '@/server/occasions/occasions';
import type { OccasionRecord } from '@/server/occasions/occasions';
import { assertArea } from '@/server/permissions/principal';
import type { Principal } from '@/server/permissions/principal';

import { endedForAddress } from './address-cases';
import { membersOn } from './candidates';
import type { Candidate } from './candidates';
import { UPCOMING_DAYS } from './limits';
import type { DateField } from './limits';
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

/** The days from `from` on (`from` included), `days` of them. */
type UpcomingRange = Readonly<{ from: string; days: number }>;

/** What the logbook holds about a member: the row's state and the status of its outbox entry. */
interface Logged {
	readonly state: (typeof dateRuleMails.$inferSelect)['state'];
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
 * The state of a mail the logbook holds with its entry (ruling R8). An open entry follows the
 * decision of the day (the member may have lost its address since); an ended one tells how it
 * ended, and a gone one sends nothing either.
 *
 * @param decision The decision of the day.
 * @param logged The logbook row of a mail.
 * @returns The state.
 */
function mailState(decision: Candidate['decision'], logged: Logged): UpcomingState {
	const { entryCode, entryStatus } = logged;
	if (OPEN_STATUSES.has(entryStatus)) return decision === 'noAddress' ? 'noAddress' : 'coming';
	if (entryStatus === 'cancelled') return 'stopped';
	if (SENT_STATUSES.has(entryStatus)) return 'sent';
	if (entryStatus !== null && endedForAddress(entryStatus, entryCode)) return 'noAddress';
	return 'notSent';
}

/**
 * The state of a coming mail. A row of the logbook decides first (a stop, a case without
 * address, a mail and how its entry stands); without one the decision of the day does.
 *
 * @param decision The decision of the day.
 * @param logged The member's row in the logbook of the year, if any.
 * @returns The state.
 */
function stateOf(decision: Candidate['decision'], logged: Logged | undefined): UpcomingState {
	if (logged === undefined) return decision === 'noAddress' ? 'noAddress' : 'coming';
	return logged.state === 'mail' ? mailState(decision, logged) : logged.state;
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
		rows.map(({ contactKey, entryCode, entryStatus, occasionId, state, year }) => [
			logbookKey(occasionId, year, contactKey),
			{ entryCode, entryStatus, state },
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
 * The occasions a list covers: the switched-on, live occasions with a date rule of the area, or
 * only the given one, also while it is off. Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param occasionId Only this occasion of the area, when given.
 * @returns The occasions, or null when the area no longer sees the field of one of them.
 */
async function coveredOccasions(
	db: Db,
	areaId: string,
	occasionId: string | undefined,
): Promise<OccasionRecord[] | null> {
	const live = await liveDateRuleOccasions(db, areaId, occasionId);
	const covered = live.filter(
		(occasion) => occasionId !== undefined || occasion.activeSince !== null,
	);
	const fields = fieldsOf(covered);
	const seen = await Promise.all(fields.map(async (field) => areaSeesField(db, areaId, field)));
	return seen.every(Boolean) ? covered : null;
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
 * @returns The mail, with base fields and the years only.
 */
function toUpcoming(found: Found, logbook: ReadonlyMap<string, Logged>): UpcomingMail {
	const { candidate, day, occasion } = found;
	const { contact } = candidate.row;
	const year = parseDate(day).year;
	const logged = logbook.get(logbookKey(occasion.id, year, contact.contactKey));
	return {
		contactId: contact.id,
		day,
		name: displayName(contact).primary,
		occasionId: occasion.id,
		occasionName: occasion.name,
		state: stateOf(candidate.decision, logged),
		year,
		years: candidate.years,
	};
}

/**
 * The coming mails of an area, without a user (the Sunday preview): for every switched-on, live
 * occasion with a date rule of the area, or only the given one (also while it is off), and every
 * day of the range, the members of the day who get a mail or are a case for „bitte anders
 * gratulieren“, with their state from the logbook. Runs queries in parallel: never inside a
 * transaction.
 *
 * @param db The database.
 * @param areaId The area.
 * @param range The days.
 * @param occasionId Only this occasion of the area, when given.
 * @returns The mails by day, occasion and name; `{ problem: 'field' }` when the area no longer sees
 *   the field of one of the occasions.
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function upcomingForArea(
	db: Db,
	areaId: string,
	range: UpcomingRange,
	occasionId?: string,
): Promise<UpcomingMail[] | { problem: 'field' }> {
	const covered = await coveredOccasions(db, areaId, occasionId);
	if (covered === null) return { problem: 'field' };
	const found = await membersOfRange(db, covered, range);
	const logbook = await logbookOf(db, found);
	return found.map((one) => toUpcoming(one, logbook)).toSorted(byDayOccasionName);
}

/**
 * The coming mails of an area for a user with `read` in it (the occasion page, the dashboard).
 * Names come from base fields, which `read` in any area shows; the years from a field the area
 * sees, or no list at all. Never inside a transaction.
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
): Promise<UpcomingMail[] | { problem: 'field' }> {
	assertArea(actor, areaId, 'read');
	return upcomingForArea(db, areaId, range, occasionId);
}

export { comingDays, upcomingForArea, upcomingMails };
export type { UpcomingMail, UpcomingRange, UpcomingState };
