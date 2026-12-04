/*
 * The expected refusals of stopping and releasing an automatic mail as the results the server
 * functions return: the occasion or the contact is gone, the member is not due, the mail is not
 * stopped, or it is too late. A missing right still throws `ForbiddenError`, as in every server
 * function; anything else that is no expected refusal stays an error. A year out of reach (before
 * the club's year, or after the next) is not due before anything is read: the pages offer only the
 * mails of the coming days.
 */
import { parseDate } from '@internationalized/date';

import { todayInClubZone } from '@/server/contacts/calendar';
import { ContactNotFoundError } from '@/server/contacts/errors';
import type { Db } from '@/server/db/client';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import type { Principal } from '@/server/permissions/principal';

import type { DateRuleMailProblem, StopInput } from './stop';
import { DateRuleMailStateError, releaseDateRuleMail, stopDateRuleMail } from './stop';

/** Why a stop or a release was refused. */
type DateRuleFailure = Readonly<{ ok: false; failure: 'gone' | DateRuleMailProblem }>;

/** A stop: whether a planned entry was cancelled (`cancelled`) or not (`stopped`), or why not. */
type StopDateRuleMailResult =
	| Readonly<{ ok: true; result: 'cancelled' | 'stopped' }>
	| DateRuleFailure;

/** A release, or why not. */
type ReleaseDateRuleMailResult = Readonly<{ ok: true }> | DateRuleFailure;

const NOT_DUE: DateRuleFailure = { failure: 'notDue', ok: false };

/**
 * The result for an error of a stop or a release.
 *
 * @param error What was thrown.
 * @returns The failure, or null when the error is not an expected refusal.
 */
function dateRuleFailure(error: unknown): DateRuleFailure | null {
	if (error instanceof OccasionNotFoundError || error instanceof ContactNotFoundError) {
		return { failure: 'gone', ok: false };
	}
	if (error instanceof DateRuleMailStateError) return { failure: error.problem, ok: false };
	return null;
}

/**
 * Whether a year is within reach of a stop or a release: the club's year of the instant or the
 * next (the coming days reach into it at the end of a year).
 *
 * @param year The year of the logbook.
 * @param now The instant.
 * @returns True for this year or the next.
 */
function yearInReach(year: number, now: Date): boolean {
	const current = parseDate(todayInClubZone(now)).year;
	return year >= current && year <= current + 1;
}

/**
 * Runs a stop or a release and turns its expected refusals into results.
 *
 * @param change The stop or the release.
 * @returns What it gave, or the failure.
 */
async function withRefusals<T>(change: () => Promise<T>): Promise<T | DateRuleFailure> {
	try {
		return await change();
	} catch (error) {
		const failure = dateRuleFailure(error);
		if (failure === null) throw error;
		return failure;
	}
}

/**
 * Stops a member's automatic mail and turns the expected refusals into results.
 *
 * @param db The database.
 * @param actor Who stops; needs `send` in the occasion's area.
 * @param input The occasion, the member and the year.
 * @param now The instant; its club day is today.
 * @returns What `stopDateRuleMail` gave, or why it was refused.
 * @throws {ForbiddenError} Without `send` in the occasion's area (for a year within reach).
 */
// oxlint-disable-next-line max-params -- the same parameters as `stopDateRuleMail`
async function stopDateRuleMailResult(
	db: Db,
	actor: Principal,
	input: StopInput,
	now: Date,
): Promise<StopDateRuleMailResult> {
	if (!yearInReach(input.year, now)) return NOT_DUE;
	return withRefusals(async () => ({
		ok: true,
		result: await stopDateRuleMail(db, actor, input, now),
	}));
}

/**
 * Releases a member's stopped mail and turns the expected refusals into results.
 *
 * @param db The database.
 * @param actor Who releases; needs `send` in the occasion's area.
 * @param input The occasion, the member and the year.
 * @param now The instant; its club day is today.
 * @returns Done, or why it was refused.
 * @throws {ForbiddenError} Without `send` in the occasion's area (for a year within reach).
 */
// oxlint-disable-next-line max-params -- the same parameters as `releaseDateRuleMail`
async function releaseDateRuleMailResult(
	db: Db,
	actor: Principal,
	input: StopInput,
	now: Date,
): Promise<ReleaseDateRuleMailResult> {
	if (!yearInReach(input.year, now)) return NOT_DUE;
	return withRefusals(async () => {
		await releaseDateRuleMail(db, actor, input, now);
		return { ok: true } as const;
	});
}

export { dateRuleFailure, releaseDateRuleMailResult, stopDateRuleMailResult };
export type { DateRuleFailure, ReleaseDateRuleMailResult, StopDateRuleMailResult };
