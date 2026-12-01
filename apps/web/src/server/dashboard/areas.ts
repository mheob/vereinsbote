/*
 * The sections of the dashboard per area (Design 10.2), one for every area in which the user has
 * `read` (the admin role alone gives none): the coming automatic mails (Design 9.1), „bitte anders
 * gratulieren“ of the coming and the last seven days with the reason (Design 9.4), the members of
 * the missed days of the last 30 days (Design 8.3, ruling R11), the problems of the days the
 * switched-on occasions can still make (Design 9.5), and the numbers of the sending overview
 * (Design 16). An area without a live occasion with a date rule gets the sending numbers only.
 *
 * Names come from base fields only, which `read` in any area shows; no contact key leaves here
 * (ruling R19). The years and the days of a rule's field appear only while the area sees that
 * field (Design 6.3, 12; rulings R22, R25): the coming mails name such an occasion instead of its
 * mails (and the problem when the area sees the field of none), and the missed members and the
 * cases of such an occasion are left out. The contact access is loaded before anything else, and
 * the areas are read one after another, never inside a transaction.
 */
import { and, count, eq, gte, inArray, sql } from 'drizzle-orm';

import { listAreas } from '@/server/areas/areas';
import { compareCodePoints } from '@/server/compare-code-points';
import { loadContactAccess } from '@/server/contacts/access';
import { todayInClubZone } from '@/server/contacts/calendar';
import { displayName } from '@/server/contacts/display-name';
import { addressCases } from '@/server/date-rules/address-cases';
import type { AddressCase } from '@/server/date-rules/address-cases';
import type { DayProblem } from '@/server/date-rules/compile';
import { unhandledMembers } from '@/server/date-rules/day-warnings';
import { CATCH_UP_DAYS, MISSED_DAYS, OTHERWISE_PAST_DAYS } from '@/server/date-rules/limits';
import type { DateField } from '@/server/date-rules/limits';
import { addDays } from '@/server/date-rules/rule';
import { comingDays, toUpcoming, upcomingDetails } from '@/server/date-rules/upcoming';
import type { Upcoming, UpcomingDetail, UpcomingMail } from '@/server/date-rules/upcoming';
import type { Db } from '@/server/db/client';
import { dateRuleDays, outboxEntries, waves } from '@/server/db/schema';
import { areaSeesField, liveDateRuleOccasions } from '@/server/occasions/occasions';
import type { OccasionRecord } from '@/server/occasions/occasions';
import { canAccessArea } from '@/server/permissions/principal';
import type { Principal } from '@/server/permissions/principal';
import { bounceCountIn } from '@/server/waves/overview';

/**
 * A member of „bitte anders gratulieren“: a coming mail without a usable address, or a case of the
 * last days (Design 9.4), with the reason; by base fields only, without a contact key.
 */
type OtherwiseCase = Readonly<
	Pick<AddressCase, 'contactId' | 'day' | 'name' | 'occasionId' | 'occasionName' | 'reason'>
>;

/** A member of a missed day who got no mail (ruling R11). */
type MissedMember = Readonly<{ occasionName: string; day: string; name: string; years: number }>;

/** A day an occasion could not make, with the code that blocks it. */
type BlockedDay = Readonly<{ occasionName: string; day: string; problem: DayProblem }>;

/** The automatic mails of an area. */
type AutomaticPart = Readonly<{
	/**
	 * Today and the next seven days, and the occasions whose field the area no longer sees; the
	 * problem instead of the mails when it sees the field of none (ruling R25).
	 */
	upcoming: Upcoming<UpcomingMail>;
	/** „Bitte anders gratulieren“: the next seven days and the last seven days, by day. */
	otherwise: readonly OtherwiseCase[];
	/** The members of the missed days of the last 30 days, by day. */
	missed: readonly MissedMember[];
	/** The blocked days the switched-on occasions can still make, by day. */
	problems: readonly BlockedDay[];
}>;

/** The section of one area. */
interface AreaDashboard {
	readonly areaId: string;
	readonly name: string;
	/** `send` in the area: stopping and releasing coming mails. */
	readonly canSend: boolean;
	/** Null when the area has no live occasion with a date rule. */
	readonly automatic: AutomaticPart | null;
	/** The uncertain and failed entries of the area's waves and its bounce marks (Design 16). */
	readonly sending: Readonly<{ uncertain: number; failed: number; bounces: number }>;
}

/** An area the user reads. */
type ReadArea = Readonly<{ areaId: string; name: string; canSend: boolean }>;

/**
 * Orders items by day, occasion and name.
 *
 * @param a An item.
 * @param b Another item.
 * @returns The order.
 */
function byDayOccasionName(
	a: Readonly<{ day: string; occasionName: string; name: string }>,
	b: Readonly<{ day: string; occasionName: string; name: string }>,
): number {
	return (
		compareCodePoints(a.day, b.day) ||
		compareCodePoints(a.occasionName, b.occasionName) ||
		compareCodePoints(a.name, b.name)
	);
}

/**
 * The key of a member's case on a day: a coming mail and a case of the logbook can be the same.
 *
 * @param one The case.
 * @returns The key.
 */
function caseKey(one: OtherwiseCase): string {
	return `${one.occasionId}|${one.day}|${one.contactId ?? ''}`;
}

/**
 * The coming mails without a usable address as cases of „bitte anders gratulieren“.
 *
 * @param details The coming mails with their reasons.
 * @returns The cases.
 */
function comingCases(details: readonly UpcomingDetail[]): OtherwiseCase[] {
	return details.flatMap(({ contactId, day, name, occasionId, occasionName, reason, state }) =>
		state === 'noAddress' && reason !== null
			? [{ contactId, day, name, occasionId, occasionName, reason }]
			: [],
	);
}

/**
 * „Bitte anders gratulieren“ of an area: the cases of the logbook and the outbox from seven days
 * ago on (`addressCases`, which leaves out those of a field the area no longer sees) and the coming
 * mails without a usable address, each member once.
 *
 * @param db The database.
 * @param areaId The area.
 * @param coming The coming mails with their reasons, of the occasions whose field the area sees.
 * @param today The club's day.
 * @returns The cases, by day, occasion and name.
 */
// oxlint-disable-next-line max-params -- the area, its coming mails and the day
async function otherwiseOf(
	db: Db,
	areaId: string,
	coming: readonly UpcomingDetail[],
	today: string,
): Promise<OtherwiseCase[]> {
	const since = addDays(today, -OTHERWISE_PAST_DAYS);
	const logged = await addressCases(db, { areaId, since });
	const cases = logged.map(
		({ contactId, day, name, occasionId, occasionName, reason }): OtherwiseCase => ({
			contactId,
			day,
			name,
			occasionId,
			occasionName,
			reason,
		}),
	);
	const known = new Set(cases.map((one) => caseKey(one)));
	const fresh = comingCases(coming).filter((one) => !known.has(caseKey(one)));
	return [...cases, ...fresh].toSorted(byDayOccasionName);
}

/**
 * The live occasions whose area still sees the field of their rule.
 *
 * @param db The database.
 * @param live The live occasions with a date rule of one area.
 * @returns Those whose field the area sees.
 */
async function seenOccasions(
	db: Db,
	live: readonly Readonly<OccasionRecord>[],
): Promise<Readonly<OccasionRecord>[]> {
	const seen = new Map<DateField, boolean>();
	const occasions: Readonly<OccasionRecord>[] = [];
	for (const occasion of live) {
		const field = occasion.dateRule?.field;
		if (field !== undefined && !seen.has(field)) {
			// oxlint-disable-next-line no-await-in-loop -- one check per field, one after another
			seen.set(field, await areaSeesField(db, occasion.areaId, field));
		}
		if (field !== undefined && seen.get(field) === true) occasions.push(occasion);
	}
	return occasions;
}

/**
 * The missed days of occasions from a day on.
 *
 * @param db The database.
 * @param occasions The occasions.
 * @param since The first day.
 * @returns Each day with its occasion, oldest first.
 */
async function missedDays(
	db: Db,
	occasions: readonly Readonly<OccasionRecord>[],
	since: string,
): Promise<{ occasion: Readonly<OccasionRecord>; day: string }[]> {
	if (occasions.length === 0) return [];
	const byId = new Map(occasions.map((occasion) => [occasion.id, occasion]));
	const occasionIds = [...byId.keys()];
	const rows = await db
		.select({ day: dateRuleDays.day, occasionId: dateRuleDays.occasionId })
		.from(dateRuleDays)
		.where(
			and(
				inArray(dateRuleDays.occasionId, occasionIds),
				eq(dateRuleDays.status, 'missed'),
				gte(dateRuleDays.day, since),
			),
		)
		.orderBy(dateRuleDays.day);
	return rows.flatMap(({ day, occasionId }) => {
		const occasion = byId.get(occasionId);
		return occasion === undefined ? [] : [{ day, occasion }];
	});
}

/**
 * The members of the missed days of the last 30 days who got no mail (ruling R11, as the warnings
 * count them), of the occasions whose field the area sees.
 *
 * @param db The database.
 * @param seen The live occasions whose field the area sees.
 * @param today The club's day.
 * @returns The members, by day, occasion and name.
 */
async function missedOf(
	db: Db,
	seen: readonly Readonly<OccasionRecord>[],
	today: string,
): Promise<MissedMember[]> {
	const missed: MissedMember[] = [];
	for (const { day, occasion } of await missedDays(db, seen, addDays(today, -MISSED_DAYS))) {
		// oxlint-disable-next-line no-await-in-loop -- one occasion and day after another
		const members = await unhandledMembers(db, occasion, day);
		for (const { row, years } of members) {
			missed.push({
				day,
				name: displayName(row.contact).primary,
				occasionName: occasion.name,
				years,
			});
		}
	}
	return missed.toSorted(byDayOccasionName);
}

/**
 * The blocked days the switched-on occasions can still make: those of the catch-up window and
 * today (Design 8.3); an older one becomes missed with the next run.
 *
 * @param db The database.
 * @param live The live occasions with a date rule of one area.
 * @param today The club's day.
 * @returns The days with their problem, by day and occasion.
 */
async function problemsOf(
	db: Db,
	live: readonly Readonly<OccasionRecord>[],
	today: string,
): Promise<BlockedDay[]> {
	const switchedOn = new Map<string, Readonly<OccasionRecord>>();
	for (const occasion of live) {
		if (occasion.activeSince !== null) switchedOn.set(occasion.id, occasion);
	}
	if (switchedOn.size === 0) return [];
	const occasionIds = [...switchedOn.keys()];
	const since = addDays(today, -CATCH_UP_DAYS);
	const rows = await db
		.select({
			day: dateRuleDays.day,
			occasionId: dateRuleDays.occasionId,
			// A blocked day always has its problem (`date_rule_days_problem_check`), and the step
			// writes only the codes of `DayProblem`.
			problem: sql<DayProblem>`${dateRuleDays.problem}`,
		})
		.from(dateRuleDays)
		.where(
			and(
				inArray(dateRuleDays.occasionId, occasionIds),
				eq(dateRuleDays.status, 'blocked'),
				gte(dateRuleDays.day, since),
			),
		);
	return rows
		.flatMap(({ day, occasionId, problem }): BlockedDay[] => {
			const occasion = switchedOn.get(occasionId);
			return occasion === undefined ? [] : [{ day, occasionName: occasion.name, problem }];
		})
		.toSorted(
			(a, b) =>
				compareCodePoints(a.day, b.day) || compareCodePoints(a.occasionName, b.occasionName),
		);
}

/**
 * The automatic mails of an area.
 *
 * @param db The database.
 * @param areaId The area.
 * @param live Its live occasions with a date rule; at least one.
 * @param now The instant; its club day is today.
 * @returns The part.
 */
// oxlint-disable-next-line max-params -- the area, its occasions and the instant
async function automaticOf(
	db: Db,
	areaId: string,
	live: readonly Readonly<OccasionRecord>[],
	now: Date,
): Promise<AutomaticPart> {
	const today = todayInClubZone(now);
	const details = await upcomingDetails(db, areaId, comingDays(now));
	const coming = 'problem' in details ? [] : details.mails;
	return {
		missed: await missedOf(db, await seenOccasions(db, live), today),
		otherwise: await otherwiseOf(db, areaId, coming, today),
		problems: await problemsOf(db, live, today),
		upcoming:
			'problem' in details
				? details
				: { hidden: details.hidden, mails: details.mails.map((detail) => toUpcoming(detail)) },
	};
}

/**
 * The numbers of the sending overview of an area: its waves' uncertain and failed entries, and its
 * bounce marks.
 *
 * @param db The database.
 * @param areaId The area.
 * @returns The numbers.
 */
async function sendingOf(db: Db, areaId: string): Promise<AreaDashboard['sending']> {
	const rows = await db
		.select({ entries: count(), status: outboxEntries.status })
		.from(outboxEntries)
		.innerJoin(waves, eq(waves.id, outboxEntries.waveId))
		.where(and(eq(waves.areaId, areaId), inArray(outboxEntries.status, ['failed', 'uncertain'])))
		.groupBy(outboxEntries.status);
	const entries = new Map(rows.map(({ entries: number, status }) => [status, number]));
	return {
		bounces: await bounceCountIn(db, [areaId]),
		failed: entries.get('failed') ?? 0,
		uncertain: entries.get('uncertain') ?? 0,
	};
}

/**
 * The section of one area.
 *
 * @param db The database.
 * @param area The area, its name and whether the user may send there.
 * @param now The instant.
 * @returns The section.
 */
async function areaDashboard(db: Db, area: ReadArea, now: Date): Promise<AreaDashboard> {
	const live = await liveDateRuleOccasions(db, area.areaId);
	return {
		...area,
		automatic: live.length === 0 ? null : await automaticOf(db, area.areaId, live, now),
		sending: await sendingOf(db, area.areaId),
	};
}

/**
 * The sections of the dashboard per area (Design 10.2): one for every area in which the user has
 * `read`, by name; none for the admin role alone. The contact access is loaded first; the areas
 * follow one after another. Never inside a transaction.
 *
 * @param db The database.
 * @param actor Who asks.
 * @param now The instant; its club day is today.
 * @returns The sections; none without `read` in any area.
 */
async function areaDashboards(db: Db, actor: Principal, now: Date): Promise<AreaDashboard[]> {
	// Not inside a transaction: the access loads its parts in parallel.
	const access = await loadContactAccess(db, actor);
	if (!access.canList) return [];
	const listed = await listAreas(db, actor);
	const readable = listed.flatMap(({ id, name }): ReadArea[] =>
		canAccessArea(actor, id, 'read')
			? [{ areaId: id, canSend: canAccessArea(actor, id, 'send'), name }]
			: [],
	);
	const dashboards: AreaDashboard[] = [];
	for (const area of readable) {
		// oxlint-disable-next-line no-await-in-loop -- one area after another (Design 10.3)
		dashboards.push(await areaDashboard(db, area, now));
	}
	return dashboards;
}

export { areaDashboards };
export type { AreaDashboard, AutomaticPart, BlockedDay, MissedMember, OtherwiseCase };
