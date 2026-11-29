import { describe, expect, it } from 'vite-plus/test';

import { ContactNotFoundError } from '@/server/contacts/errors';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import { ForbiddenError } from '@/server/permissions/principal';

import { dateRuleFailure } from './failures';
import { DateRuleMailStateError } from './stop';

describe(dateRuleFailure, () => {
	it('says gone for an occasion or a contact that does not exist', () => {
		expect(dateRuleFailure(new OccasionNotFoundError())).toStrictEqual({
			failure: 'gone',
			ok: false,
		});
		expect(dateRuleFailure(new ContactNotFoundError())).toStrictEqual({
			failure: 'gone',
			ok: false,
		});
	});

	it('names the problem of a mail that cannot be stopped or released', () => {
		for (const problem of ['notDue', 'notStopped', 'tooLate'] as const) {
			expect(dateRuleFailure(new DateRuleMailStateError(problem))).toStrictEqual({
				failure: problem,
				ok: false,
			});
		}
	});

	it('leaves a missing right and anything else an error', () => {
		expect(dateRuleFailure(new ForbiddenError('Forbidden'))).toBeNull();
		expect(dateRuleFailure(new Error('boom'))).toBeNull();
	});
});
