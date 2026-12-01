/*
 * The warnings of the date rules to the responsibles about the days of an occasion (Design 8.3,
 * 9.5). A day a problem blocked (the area no longer sees the field, the template does not compile
 * or lacks a required brand value, the sender is no longer released): once per occasion and day,
 * with the reason as text; a missing brand value also to the active admins, who alone change the
 * brand. Under ruling R9 a lasting problem blocks one day after another, and each gets its own
 * warning. The days an occasion missed (older than the catch-up window and never done; a blocked
 * day that aged out keeps its problem and is warned about again as missed): once per occasion and
 * run, with the number of members who got no mail (ruling R11) and a button to the start page. A
 * missed day on which no member missed a mail is only marked warned, without a mail or a log
 * entry (ruling R21); when the area no longer sees the field the number is unknown, and every day
 * is warned about without it.
 *
 * Each warning goes through `deliverNotice`: its recipients are read first, then it claims its
 * days (`warned_at`) in one statement, so it goes out once; one that reached nobody gives them
 * back and waits an hour. Archived occasions get no warnings. The warnings name no member and no
 * value; the activity log carries ids, the problem code and counts.
 */
import { parseDate } from '@internationalized/date';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { normalizeEmail } from '@/server/auth/email';
import { activeAdmins } from '@/server/contacts/stale-import';
import type { Db } from '@/server/db/client';
import { areas, dateRuleDays, dateRuleMails, occasions } from '@/server/db/schema';
import { deliverEach, deliverNotice, waitInMap } from '@/server/mail/notice-delivery';
import type { NoticeWait, Recipient } from '@/server/mail/notice-delivery';
import type { SystemMailer } from '@/server/mail/system-mailer';
import { areaSeesField, liveDateRuleOccasions } from '@/server/occasions/occasions';
import type { OccasionRecord } from '@/server/occasions/occasions';
import type { TickContext } from '@/server/tick/tick';

import { membersOn } from './candidates';
import type { Candidate } from './candidates';
import { areaResponsibles } from './responsibles';
import { missedWarningMail, problemWarningMail } from './warning-content';

/** What the warnings of one run share. */
interface WarningRun {
	readonly ctx: TickContext;
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	readonly mailer: SystemMailer;
	readonly now: Date;
	/** The start page. */
	readonly link: string;
}

/** An occasion of a warning, with its area. */
interface WarnedOccasion {
	readonly occasionId: string;
	readonly occasionName: string;
	readonly areaId: string;
	readonly areaName: string;
}

/** A blocked day no warning named yet. */
interface BlockedDay extends WarnedOccasion {
	readonly day: string;
	/** The code that blocks it. */
	readonly problem: string;
}

/** An occasion with missed days no warning named yet. */
interface MissedOccasion extends WarnedOccasion {
	/** The days, oldest first. */
	readonly days: readonly string[];
}

/** The occasion and the area of a day, as the queries read them. */
const occasionColumns = {
	areaId: occasions.areaId,
	areaName: areas.name,
	occasionId: occasions.id,
	occasionName: occasions.name,
};

/**
 * The days of a status no warning named yet, of the occasions that are not archived.
 *
 * @param status The status.
 * @returns The condition on the joined days and occasions.
 */
function unwarned(status: 'blocked' | 'missed'): SQL | undefined {
	return and(
		eq(dateRuleDays.status, status),
		isNull(dateRuleDays.warnedAt),
		isNull(occasions.archivedAt),
	);
}

/**
 * Makes what the warnings of a run share.
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns The run.
 */
function runOf(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): WarningRun {
	return { ctx, link: new URL('/', ctx.env.appUrl).toString(), mailer, now: ctx.now() };
}

/**
 * The wait of a warning that reached nobody, in `date_rule_warning_retry`.
 *
 * @param run The run; the wait starts and is judged from its instant.
 * @param retryKey The warning: `problem:<occasionId>:<day>` or `missed:<occasionId>`.
 * @returns The wait.
 */
function retryWait(run: Readonly<WarningRun>, retryKey: string): NoticeWait {
	return waitInMap(run.ctx.db, { map: 'date_rule_warning_retry', now: run.now, retryKey });
}

/**
 * Takes a run's claim back from days, so the next run warns about them.
 *
 * @param run The run.
 * @param occasionId The occasion.
 * @param days The days.
 */
async function releaseDays(
	run: Readonly<WarningRun>,
	occasionId: string,
	days: readonly string[],
): Promise<void> {
	await run.ctx.db
		.update(dateRuleDays)
		.set({ warnedAt: null })
		.where(
			and(
				eq(dateRuleDays.occasionId, occasionId),
				inArray(dateRuleDays.day, [...days]),
				eq(dateRuleDays.warnedAt, run.now),
			),
		);
}

/**
 * Claims days of a status for a run's warning, in one statement.
 *
 * @param run The run; its instant marks the days.
 * @param status The status the days must still have.
 * @param days The occasion and its days.
 * @param days.occasionId The occasion.
 * @param days.days The days.
 * @returns True when it claimed a day.
 */
async function claimDays(
	run: Readonly<WarningRun>,
	status: 'blocked' | 'missed',
	days: Readonly<{ occasionId: string; days: readonly string[] }>,
): Promise<boolean> {
	const claimed = await run.ctx.db
		.update(dateRuleDays)
		.set({ warnedAt: run.now })
		.where(
			and(
				eq(dateRuleDays.occasionId, days.occasionId),
				inArray(dateRuleDays.day, [...days.days]),
				eq(dateRuleDays.status, status),
				isNull(dateRuleDays.warnedAt),
			),
		)
		.returning({ day: dateRuleDays.day });
	return claimed.length > 0;
}

/**
 * The blocked days no warning named yet, oldest first, then by occasion.
 *
 * @param db The database.
 * @returns The days.
 */
async function blockedDays(db: Db): Promise<BlockedDay[]> {
	// A blocked day always has its problem (`date_rule_days_problem_check`).
	const problem = sql<string>`coalesce(${dateRuleDays.problem}, '')`;
	return db
		.select({ ...occasionColumns, day: dateRuleDays.day, problem })
		.from(dateRuleDays)
		.innerJoin(occasions, eq(occasions.id, dateRuleDays.occasionId))
		.innerJoin(areas, eq(areas.id, occasions.areaId))
		.where(unwarned('blocked'))
		.orderBy(dateRuleDays.day, occasions.name, occasions.id);
}

/**
 * Who gets the warning about a blocked day: the area's responsibles, and for a missing brand value
 * also the active admins, each address once.
 *
 * @param db The database.
 * @param blocked The day.
 * @returns The recipients.
 */
async function problemRecipients(db: Db, blocked: Readonly<BlockedDay>): Promise<Recipient[]> {
	const responsibles = await areaResponsibles(db, blocked.areaId);
	if (blocked.problem !== 'missingBrand') return responsibles;
	const known = new Set(responsibles.map(({ email }) => normalizeEmail(email)));
	const admins = await activeAdmins(db);
	return [...responsibles, ...admins.filter(({ email }) => !known.has(normalizeEmail(email)))];
}

/**
 * Warns about a blocked day (`deliverNotice`), unless an earlier try still waits.
 *
 * @param run The run.
 * @param blocked The day.
 */
async function warnBlockedDay(
	run: Readonly<WarningRun>,
	blocked: Readonly<BlockedDay>,
): Promise<void> {
	const { db } = run.ctx;
	const { day, occasionId, problem } = blocked;
	const wait = retryWait(run, `problem:${occasionId}:${day}`);
	if (await wait.isWaiting()) return;
	const recipients = await problemRecipients(db, blocked);
	await deliverNotice(db, {
		audit: {
			action: 'date_rules.problem_warned',
			details: { problem },
			target: `occasion:${occasionId}`,
		},
		claim: async () => claimDays(run, 'blocked', { days: [day], occasionId }),
		giveBack: async () => releaseDays(run, occasionId, [day]),
		logLabel: 'date rule warning mail failed',
		mail: (recipient) => ({
			...problemWarningMail({
				areaName: blocked.areaName,
				day,
				link: run.link,
				locale: recipient.locale,
				name: recipient.name,
				occasionName: blocked.occasionName,
				problem,
			}),
			locale: recipient.locale,
			to: recipient.email,
		}),
		mailer: run.mailer,
		recipients,
		wait,
	});
}

/**
 * Warns the responsibles about the blocked days no warning named yet (Design 9.5): one mail per
 * occasion and day with the reason as text; a missing brand value also goes to the active admins.
 * Not past the tick's deadline; the days left follow with the next run. A failing warning does not
 * stop the others.
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns Whether the deadline left days.
 * @throws {AggregateError} When warnings failed; their days are given back.
 */
async function warnBlockedDays(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<{ moreWork: boolean }> {
	const run = runOf(ctx, mailer);
	return deliverEach(ctx, await blockedDays(ctx.db), {
		deliver: async (blocked) => warnBlockedDay(run, blocked),
		idOf: ({ occasionId }) => occasionId,
		label: 'date rule problem warning failed',
	});
}

/**
 * The occasions with missed days no warning named yet, by name, each with its days, oldest first.
 *
 * @param db The database.
 * @returns The occasions.
 */
async function missedOccasions(db: Db): Promise<MissedOccasion[]> {
	const rows = await db
		.select({ ...occasionColumns, day: dateRuleDays.day })
		.from(dateRuleDays)
		.innerJoin(occasions, eq(occasions.id, dateRuleDays.occasionId))
		.innerJoin(areas, eq(areas.id, occasions.areaId))
		.where(unwarned('missed'))
		.orderBy(occasions.name, occasions.id, dateRuleDays.day);
	const grouped = new Map<string, MissedOccasion>();
	for (const { day, ...occasion } of rows) {
		const missed = grouped.get(occasion.occasionId) ?? { ...occasion, days: [] };
		grouped.set(occasion.occasionId, { ...missed, days: [...missed.days, day] });
	}
	return [...grouped.values()];
}

/**
 * The members of a day who got no mail: those `membersOn` finds for a mail or „bitte anders
 * gratulieren“ who have no row in the logbook of the year (ruling R11). A day done early and
 * blocked later can age out while its mails went out; members with a row (a mail, a stop, a case
 * without address) were handled. The warnings count them, the dashboard lists them.
 *
 * @param db The database.
 * @param occasion The occasion; it must have a date rule.
 * @param day The day.
 * @returns The members, in no particular order.
 */
async function unhandledMembers(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	day: string,
): Promise<Candidate[]> {
	const due = await membersOn(db, occasion, day);
	const unexcluded = due.filter(({ decision }) => decision !== 'excluded');
	const keys = unexcluded.map(({ row }) => row.contact.contactKey);
	if (keys.length === 0) return [];
	const { year } = parseDate(day);
	const logged = await db
		.select({ contactKey: dateRuleMails.contactKey })
		.from(dateRuleMails)
		.where(
			and(
				eq(dateRuleMails.occasionId, occasion.id),
				eq(dateRuleMails.year, year),
				inArray(dateRuleMails.contactKey, keys),
			),
		);
	const handled = new Set(logged.map(({ contactKey }) => contactKey));
	return unexcluded.filter(({ row }) => !handled.has(row.contact.contactKey));
}

/** What a warning says about the missed days of an occasion. */
interface MissedCount {
	/** The days it names: those with members who got no mail, or every day when that is unknown. */
	readonly days: readonly string[];
	/** The members who got no mail on them; null when the area no longer sees the field. */
	readonly members: number | null;
	/** The days on which no member missed a mail: marked warned without a warning (ruling R21). */
	readonly quiet: readonly string[];
}

/**
 * How many members got no mail on each missed day. The number is not told when the area no longer
 * sees the field of the rule, so it tells nothing about the field (Design 6.3).
 *
 * @param db The database.
 * @param occasion The occasion, with its date rule.
 * @param days The missed days, oldest first.
 * @returns The days with members and their number, and the days without; every day and no number
 *   when the area does not see the field.
 */
async function countMissed(
	db: Db,
	occasion: Readonly<OccasionRecord>,
	days: readonly string[],
): Promise<MissedCount> {
	const rule = occasion.dateRule;
	if (rule === null || !(await areaSeesField(db, occasion.areaId, rule.field))) {
		return { days, members: null, quiet: [] };
	}
	const counted: { day: string; members: number }[] = [];
	for (const day of days) {
		// oxlint-disable-next-line no-await-in-loop -- one short query per day, one after another
		const members = await unhandledMembers(db, occasion, day);
		counted.push({ day, members: members.length });
	}
	const named = counted.filter(({ members }) => members > 0);
	return {
		days: named.map(({ day }) => day),
		members: named.reduce((sum, { members }) => sum + members, 0),
		quiet: counted.filter(({ members }) => members === 0).map(({ day }) => day),
	};
}

/**
 * Counts the members of an occasion's missed days and marks the days on which nobody missed a
 * mail warned, without a warning or a log entry.
 *
 * @param run The run.
 * @param missed The occasion and its days.
 * @returns What the warning says, or null when the occasion is no longer live.
 */
async function countAndMarkQuiet(
	run: Readonly<WarningRun>,
	missed: Readonly<MissedOccasion>,
): Promise<MissedCount | null> {
	const { db } = run.ctx;
	const { occasionId } = missed;
	const [occasion] = await liveDateRuleOccasions(db, missed.areaId, occasionId);
	if (occasion === undefined) return null;
	const counted = await countMissed(db, occasion, missed.days);
	if (counted.quiet.length > 0) {
		await claimDays(run, 'missed', { days: counted.quiet, occasionId });
	}
	return counted;
}

/**
 * Warns about the missed days of an occasion on which members got no mail (`deliverNotice`),
 * unless an earlier try still waits or the occasion is no longer live; the days nobody missed a
 * mail on are only marked warned.
 *
 * @param run The run.
 * @param missed The occasion and its days.
 */
async function warnMissedOccasion(
	run: Readonly<WarningRun>,
	missed: Readonly<MissedOccasion>,
): Promise<void> {
	const { db } = run.ctx;
	const { occasionId } = missed;
	const wait = retryWait(run, `missed:${occasionId}`);
	if (await wait.isWaiting()) return;
	const counted = await countAndMarkQuiet(run, missed);
	if (counted === null || counted.days.length === 0) return;
	const { days, members } = counted;
	const recipients = await areaResponsibles(db, missed.areaId);
	await deliverNotice(db, {
		audit: {
			action: 'date_rules.missed_warned',
			details:
				members === null ? { days: days.length, problem: 'field' } : { days: days.length, members },
			target: `occasion:${occasionId}`,
		},
		claim: async () => claimDays(run, 'missed', { days, occasionId }),
		giveBack: async () => releaseDays(run, occasionId, days),
		logLabel: 'date rule warning mail failed',
		mail: (recipient) => ({
			...missedWarningMail({
				areaName: missed.areaName,
				days,
				link: run.link,
				locale: recipient.locale,
				members,
				name: recipient.name,
				occasionName: missed.occasionName,
			}),
			locale: recipient.locale,
			to: recipient.email,
		}),
		mailer: run.mailer,
		recipients,
		wait,
	});
}

/**
 * Warns the responsibles about the days occasions missed (Design 8.3, 9.5): one mail per occasion
 * and run with its missed days no warning named yet and the number of members who got no mail; a
 * day on which nobody missed a mail is only marked warned (ruling R21).
 * Not past the tick's deadline; the occasions left follow with the next run. A failing warning
 * does not stop the others.
 *
 * @param ctx The tick.
 * @param mailer The system mailer.
 * @returns Whether the deadline left occasions.
 * @throws {AggregateError} When warnings failed; their days are given back.
 */
async function warnMissedDays(
	ctx: TickContext,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the mailer is a behavior, not data
	mailer: SystemMailer,
): Promise<{ moreWork: boolean }> {
	const run = runOf(ctx, mailer);
	return deliverEach(ctx, await missedOccasions(ctx.db), {
		deliver: async (missed) => warnMissedOccasion(run, missed),
		idOf: ({ occasionId }) => occasionId,
		label: 'date rule missed warning failed',
	});
}

export { unhandledMembers, warnBlockedDays, warnMissedDays };
