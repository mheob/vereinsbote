/*
 * The expected refusals of stopping and releasing an automatic mail as the results the server
 * functions return: the occasion or the contact is gone, the member is not due, the mail is not
 * stopped, or it is too late. A missing right still throws `ForbiddenError`, as in every server
 * function; anything else that is no expected refusal stays an error.
 */
import { ContactNotFoundError } from '@/server/contacts/errors';
import { OccasionNotFoundError } from '@/server/occasions/errors';

import { DateRuleMailStateError } from './stop';
import type { DateRuleMailProblem } from './stop';

/** Why a stop or a release was refused. */
type DateRuleFailure = Readonly<{ ok: false; failure: 'gone' | DateRuleMailProblem }>;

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

export { dateRuleFailure };
export type { DateRuleFailure };
