/*
 * Stopping and releasing a single automatic mail of an occasion with a date rule (Design 9.2), both
 * with `send` in the occasion's area; the admin role alone gives neither. A stop holds for an
 * occasion, a member and a year. Before the day makes the mail, it records the member's logbook row
 * as stopped, so the day makes none; once the mail waits in the outbox as planned, it cancels that
 * one entry; such a mail can be stopped also when the rule no longer finds its member (a changed
 * group or date, ruling R16). A mail on its way or ended cannot be stopped any more. Releasing
 * takes a stop back until the end of the occasion's day, as long as no mail went out: it deletes
 * the logbook row, so the next run (today stays open until midnight, Design 8.3) makes the mail in
 * a further wave. A mail whose whole wave was stopped (`stopWave`) is released the same way (ruling
 * R12).
 *
 * Locks go in one order, as in `stopWave`: the occasion held for share (as the day's transaction
 * `runDay` holds it), then the logbook row, then the entry. The day writes the row before it makes
 * the entry, and the outbox locks entries only, so nothing waits in the other order. A day that
 * wrote the row first is waited for and its entry cancelled; a stop that wrote it first keeps the
 * day from making a mail. The activity log names the member by `auditTarget`, with the occasion and
 * the year.
 */
import { CalendarDate, parseDate } from '@internationalized/date';
import { and, eq, gte, ne } from 'drizzle-orm';

import { writeAudit } from '@/server/audit/audit';
import { todayInClubZone } from '@/server/contacts/calendar';
import { ContactNotFoundError } from '@/server/contacts/errors';
import { auditTarget } from '@/server/contacts/suppressions';
import type { Db } from '@/server/db/client';
import { contacts, dateRuleMails, occasions, outboxEntries } from '@/server/db/schema';
import type { ContactRecord } from '@/server/db/schema';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import { areaSeesField, getOccasion } from '@/server/occasions/occasions';
import type { OccasionDateRule, OccasionRecord } from '@/server/occasions/occasions';
import { assertArea } from '@/server/permissions/principal';
import type { Principal } from '@/server/permissions/principal';

import { memberOn } from './candidates';
import { nextAnniversary } from './rule';

/** Which mail: an occasion with a date rule, a member and the year of the logbook. */
type StopInput = Readonly<{ occasionId: string; contactId: string; year: number }>;

/**
 * Why a mail cannot be stopped or released: it is on its way or ended, or its day has passed
 * (`tooLate`); it is not stopped (`notStopped`); the member is not due on a day of the year from
 * today on (`notDue`).
 */
type DateRuleMailProblem = 'notDue' | 'notStopped' | 'tooLate';

/** The member a stop or a release is about. */
type StopMember = Readonly<
	Pick<
		ContactRecord,
		'birthDate' | 'contactKey' | 'customerNumber' | 'entryDate' | 'id' | 'kind' | 'memberNumber'
	>
>;

/** The day a member is due on, and its years then. */
type DueDay = Readonly<{ day: string; years: number }>;

/** What a stop or a release writes to the activity log. */
type MailLog = Readonly<{
	action: 'occasion.mail_released' | 'occasion.mail_stopped';
	actor: Principal;
	member: StopMember;
	input: StopInput;
	now: Date;
}>;

/** A mail cannot be stopped or released; `problem` says why. The message names no member. */
class DateRuleMailStateError extends Error {
	public readonly problem: DateRuleMailProblem;

	public constructor(problem: DateRuleMailProblem) {
		super('The automatic mail cannot be changed so.');
		this.name = 'DateRuleMailStateError';
		this.problem = problem;
	}
}

/** January, the first month of a year. */
const JANUARY = 1;

/**
 * The occasion of a stop or a release, for a user who may send in its area.
 *
 * @param db The database.
 * @param actor Who stops or releases.
 * @param occasionId The occasion.
 * @returns The occasion.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 */
async function occasionForSend(
	db: Db,
	actor: Principal,
	occasionId: string,
): Promise<OccasionRecord> {
	const occasion = await getOccasion(db, actor, occasionId);
	assertArea(actor, occasion.areaId, 'send');
	return occasion;
}

/**
 * The member a stop or a release is about. Only a member counts: the logbook key has no kind, so a
 * partner's number would meet a member's row.
 *
 * @param db The database.
 * @param contactId The contact.
 * @returns Its number, key and date fields.
 * @throws {ContactNotFoundError} When no contact has the id.
 */
async function loadMember(db: Db, contactId: string): Promise<StopMember> {
	const [row] = await db
		.select({
			birthDate: contacts.birthDate,
			contactKey: contacts.contactKey,
			customerNumber: contacts.customerNumber,
			entryDate: contacts.entryDate,
			id: contacts.id,
			kind: contacts.kind,
			memberNumber: contacts.memberNumber,
		})
		.from(contacts)
		.where(and(eq(contacts.id, contactId), eq(contacts.kind, 'member')));
	if (row === undefined) throw new ContactNotFoundError();
	return row;
}

/** The member, the year and today in the club's time zone, of a stop. */
type DueQuery = Readonly<{ member: StopMember; year: number; today: string }>;

/**
 * The anniversary of a member's field date in a year, from today on, when `membersOn` finds the
 * member then (the rule names its years, it is in the group).
 *
 * @param db The database.
 * @param occasion The occasion.
 * @param rule Its date rule.
 * @param due The member, the year and today.
 * @returns The day and the years, or null.
 */
// oxlint-disable-next-line max-params -- the occasion's rule beside the parts of `dueDayOf`
async function anniversaryDayOf(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	rule: Readonly<OccasionDateRule>,
	due: DueQuery,
): Promise<DueDay | null> {
	const { member, today, year } = due;
	const fieldDate = member[rule.field];
	if (fieldDate === null) return null;
	const firstOfYear = new CalendarDate(year, JANUARY, 1).toString();
	const next = nextAnniversary(fieldDate, firstOfYear > today ? firstOfYear : today);
	if (next === null || parseDate(next.day).year !== year) return null;
	const candidate = await memberOn(db, occasion, { contactId: member.id, day: next.day });
	return candidate === null ? null : { day: next.day, years: candidate.years };
}

/**
 * The day of a member's mail of a year that the logbook planned from today on and whose entry
 * still waits in the outbox as planned (ruling R16): it goes out also when the rule no longer finds
 * the member (a changed group or date), so it can still be stopped.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @param due The member, the year and today.
 * @returns The day and the years the logbook records, or null without such a mail.
 */
async function plannedDayOf(db: Db, occasionId: string, due: DueQuery): Promise<DueDay | null> {
	const [row] = await db
		.select({ day: dateRuleMails.occasionDate, years: dateRuleMails.years })
		.from(dateRuleMails)
		.innerJoin(outboxEntries, eq(outboxEntries.id, dateRuleMails.entryId))
		.where(
			and(
				eq(dateRuleMails.occasionId, occasionId),
				eq(dateRuleMails.contactKey, due.member.contactKey),
				eq(dateRuleMails.year, due.year),
				eq(dateRuleMails.state, 'mail'),
				eq(outboxEntries.status, 'planned'),
				gte(dateRuleMails.occasionDate, due.today),
			),
		);
	return row ?? null;
}

/**
 * The day of a year on which a member is due, from today on: the anniversary of its field date in
 * that year, when `membersOn` finds it then (the rule names its years, it is in the group), else
 * the day of a mail the logbook planned for it that year and that still waits in the outbox
 * (ruling R16). Only while the occasion's area sees the rule's field (Design 6.3): otherwise the
 * answer would tell a user of the area about a field it does not see, so the member counts as not
 * due. Runs queries in parallel: never inside a transaction.
 *
 * @param db The database.
 * @param occasion The occasion.
 * @param due The member, the year and today in the club's time zone.
 * @returns The day and the years, or null when the member is not due on a day of the year from
 *   today on (also for an occasion without a date rule, or whose area no longer sees its field).
 */
async function dueDayOf(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	due: DueQuery,
): Promise<DueDay | null> {
	const rule = occasion.dateRule;
	if (rule === null || !(await areaSeesField(db, occasion.areaId, rule.field))) return null;
	return (
		(await anniversaryDayOf(db, occasion, rule, due)) ?? (await plannedDayOf(db, occasion.id, due))
	);
}

/**
 * Holds the occasion until the transaction ends, as the day's transaction does, so it cannot be
 * removed meanwhile.
 *
 * @param tx The transaction.
 * @param occasionId The occasion.
 * @throws {OccasionNotFoundError} When it was deleted since it was read.
 */
async function holdOccasion(tx: Db, occasionId: string): Promise<void> {
	const [row] = await tx
		.select({ id: occasions.id })
		.from(occasions)
		.where(eq(occasions.id, occasionId))
		.for('share');
	if (row === undefined) throw new OccasionNotFoundError();
}

/**
 * Records the member's logbook row of the year as stopped: a new row, or the row of a mail or of
 * „bitte anders gratulieren“ (its reason cleared, so a stopped row never carries one). A row that
 * is stopped already stays as it is.
 *
 * @param tx The transaction.
 * @param stop Who stops, the member, its due day and the input.
 * @returns The row's entry (null without one), or null when the row was stopped already.
 */
async function stopRow(
	tx: Db,
	stop: Readonly<{ actor: Principal; member: StopMember; due: DueDay; input: StopInput }>,
): Promise<{ entryId: string | null } | null> {
	const { actor, due, input, member } = stop;
	const [row] = await tx
		.insert(dateRuleMails)
		.values({
			contactId: member.id,
			contactKey: member.contactKey,
			occasionDate: due.day,
			occasionId: input.occasionId,
			state: 'stopped',
			stoppedByUserId: actor.userId,
			year: input.year,
			years: due.years,
		})
		.onConflictDoUpdate({
			set: { reason: null, state: 'stopped', stoppedByUserId: actor.userId },
			setWhere: ne(dateRuleMails.state, 'stopped'),
			target: [dateRuleMails.occasionId, dateRuleMails.contactKey, dateRuleMails.year],
		})
		.returning({ entryId: dateRuleMails.entryId });
	return row ?? null;
}

/**
 * Cancels the entry of a stopped mail while it is planned (Design 9.2), under a row lock, so the
 * outbox cannot take it meanwhile.
 *
 * @param tx The transaction.
 * @param entryId The entry.
 * @returns `cancelled`, or `stopped` when the entry is gone or cancelled already (its wave was
 *   stopped).
 * @throws {DateRuleMailStateError} When the mail is on its way or ended (`tooLate`).
 */
async function cancelEntry(tx: Db, entryId: string): Promise<'cancelled' | 'stopped'> {
	const [entry] = await tx
		.select({ status: outboxEntries.status })
		.from(outboxEntries)
		.where(eq(outboxEntries.id, entryId))
		.for('no key update');
	if (entry === undefined || entry.status === 'cancelled') return 'stopped';
	if (entry.status !== 'planned') throw new DateRuleMailStateError('tooLate');
	await tx.update(outboxEntries).set({ status: 'cancelled' }).where(eq(outboxEntries.id, entryId));
	return 'cancelled';
}

/**
 * Writes a stop or a release to the activity log: the member by its audit target, the occasion
 * and the year.
 *
 * @param tx The transaction.
 * @param log What happened, who did it, the member, the input and the instant.
 */
async function logMail(tx: Db, log: MailLog): Promise<void> {
	await writeAudit(tx, {
		action: log.action,
		actorUserId: log.actor.userId,
		at: log.now,
		details: { occasionId: log.input.occasionId, year: log.input.year },
		target: auditTarget(log.member),
	});
}

/**
 * Stops a member's automatic mail of an occasion in a year (Design 9.2): before the day makes it,
 * the logbook row is recorded as stopped; a mail that waits in the outbox as planned is cancelled.
 * A mail stopped already changes nothing and logs nothing.
 *
 * @param db The database.
 * @param actor Who stops; needs `send` in the occasion's area.
 * @param input The occasion, the member and the year.
 * @param now The instant; its club day is today.
 * @returns `cancelled` when a planned entry was cancelled, else `stopped`.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 * @throws {ContactNotFoundError} When no contact has the id.
 * @throws {DateRuleMailStateError} When the member is not due on a day of the year from today on
 *   (`notDue`), or its mail is on its way or ended (`tooLate`, nothing changes).
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function stopDateRuleMail(
	db: Db,
	actor: Principal,
	input: StopInput,
	now: Date,
): Promise<'cancelled' | 'stopped'> {
	const occasion = await occasionForSend(db, actor, input.occasionId);
	const member = await loadMember(db, input.contactId);
	const today = todayInClubZone(now);
	const due = await dueDayOf(db, occasion, { member, today, year: input.year });
	if (due === null) throw new DateRuleMailStateError('notDue');
	return db.transaction(async (tx) => {
		await holdOccasion(tx, occasion.id);
		const row = await stopRow(tx, { actor, due, input, member });
		if (row === null) return 'stopped';
		const outcome = row.entryId === null ? 'stopped' : await cancelEntry(tx, row.entryId);
		await logMail(tx, { action: 'occasion.mail_stopped', actor, input, member, now });
		return outcome;
	});
}

/**
 * Whether a logbook row is a stopped mail that can be released (ruling R12): a stopped row whose
 * entry is missing or cancelled, or a mail row whose entry was cancelled by a stop of its wave.
 *
 * @param row The row's state and the status of its entry (null when it has none).
 * @returns True when it can be released.
 */
function isReleasable(
	row: Readonly<{
		state: (typeof dateRuleMails.$inferSelect)['state'];
		entryStatus: (typeof outboxEntries.$inferSelect)['status'] | null;
	}>,
): boolean {
	const cancelled = row.entryStatus === 'cancelled';
	if (row.state === 'stopped') return cancelled || row.entryStatus === null;
	return row.state === 'mail' && cancelled;
}

/**
 * Releases a member's stopped mail of an occasion in a year (Design 9.2), until the end of the
 * occasion's day: the logbook row is deleted, so the next run makes the mail in a further wave.
 *
 * @param db The database.
 * @param actor Who releases; needs `send` in the occasion's area.
 * @param input The occasion, the member and the year.
 * @param now The instant; its club day is today.
 * @throws {OccasionNotFoundError} When no occasion has the id.
 * @throws {ForbiddenError} Without `send` in the occasion's area.
 * @throws {ContactNotFoundError} When no contact has the id.
 * @throws {DateRuleMailStateError} When the mail is not stopped (`notStopped`) or its day has passed
 *   (`tooLate`).
 */
// oxlint-disable-next-line max-params -- the plan's interface fixes these parameters
async function releaseDateRuleMail(
	db: Db,
	actor: Principal,
	input: StopInput,
	now: Date,
): Promise<void> {
	const occasion = await occasionForSend(db, actor, input.occasionId);
	const member = await loadMember(db, input.contactId);
	const today = todayInClubZone(now);
	await db.transaction(async (tx) => {
		await holdOccasion(tx, occasion.id);
		const [row] = await tx
			.select({
				entryStatus: outboxEntries.status,
				id: dateRuleMails.id,
				occasionDate: dateRuleMails.occasionDate,
				state: dateRuleMails.state,
			})
			.from(dateRuleMails)
			.leftJoin(outboxEntries, eq(outboxEntries.id, dateRuleMails.entryId))
			.where(
				and(
					eq(dateRuleMails.occasionId, occasion.id),
					eq(dateRuleMails.contactKey, member.contactKey),
					eq(dateRuleMails.year, input.year),
				),
			)
			.for('update', { of: dateRuleMails });
		if (row === undefined || !isReleasable(row)) throw new DateRuleMailStateError('notStopped');
		if (row.occasionDate < today) throw new DateRuleMailStateError('tooLate');
		await tx.delete(dateRuleMails).where(eq(dateRuleMails.id, row.id));
		await logMail(tx, { action: 'occasion.mail_released', actor, input, member, now });
	});
}

export { DateRuleMailStateError, releaseDateRuleMail, stopDateRuleMail };
export type { DateRuleMailProblem, StopInput };
