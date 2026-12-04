import { describe, expect, it } from 'vite-plus/test';

import { ContactNotFoundError } from '@/server/contacts/errors';
import { userWith } from '@/server/contacts/testing';
import { OccasionNotFoundError } from '@/server/occasions/errors';
import type { Principal } from '@/server/permissions/principal';
import { ForbiddenError } from '@/server/permissions/principal';

import { dateRuleFailure, releaseDateRuleMailResult, stopDateRuleMailResult } from './failures';
import { DateRuleMailStateError } from './stop';
import type { DateRuleClub } from './testing';
import { insertMember, setUpDateRuleClub } from './testing';

/** 10:00 in Berlin on 2026-12-30: the coming days reach into 2027. */
const END_OF_YEAR = new Date('2026-12-30T09:00:00.000Z');
const NOT_DUE = { failure: 'notDue', ok: false } as const;

/** The birthday club with a member who turns 40 on 2027-01-05 and a user who may send. */
interface YearClub extends DateRuleClub {
	readonly sender: Principal;
	readonly memberId: string;
}

/**
 * The club of the date rule fixtures with a member born 1987-01-05 and a user with `send` in
 * "Mitglieder".
 *
 * @returns The club.
 */
async function yearClub(): Promise<YearClub> {
	const c = await setUpDateRuleClub();
	const memberId = await insertMember(c.db, '1', { birthDate: '1987-01-05' });
	return { ...c, memberId, sender: await userWith(c.db, { [c.membersAreaId]: 'send' }) };
}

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

describe(stopDateRuleMailResult, () => {
	it('stops a mail of the next year while its day lies ahead', async () => {
		const c = await yearClub();
		const input = { contactId: c.memberId, occasionId: c.occasion.id, year: 2027 };

		await expect(stopDateRuleMailResult(c.db, c.sender, input, END_OF_YEAR)).resolves.toStrictEqual(
			{ ok: true, result: 'stopped' },
		);
	});

	it('refuses a year before the club year or after the next as not due, before anything else', async () => {
		const c = await yearClub();
		const stranger = await userWith(c.db, { [c.partnersAreaId]: 'send' });
		for (const year of [2025, 2028]) {
			const input = { contactId: c.memberId, occasionId: c.occasion.id, year };

			// oxlint-disable-next-line no-await-in-loop -- one year after the other
			await expect(
				stopDateRuleMailResult(c.db, c.sender, input, END_OF_YEAR),
			).resolves.toStrictEqual(NOT_DUE);
			// oxlint-disable-next-line no-await-in-loop -- see above
			await expect(
				stopDateRuleMailResult(c.db, stranger, input, END_OF_YEAR),
			).resolves.toStrictEqual(NOT_DUE);
		}
	});

	it('turns the expected refusals into results and keeps a missing right an error', async () => {
		const c = await yearClub();
		const gone = { contactId: crypto.randomUUID(), occasionId: c.occasion.id, year: 2027 };

		await expect(stopDateRuleMailResult(c.db, c.sender, gone, END_OF_YEAR)).resolves.toStrictEqual({
			failure: 'gone',
			ok: false,
		});

		const input = { contactId: c.memberId, occasionId: c.occasion.id, year: 2027 };

		await expect(stopDateRuleMailResult(c.db, c.reader, input, END_OF_YEAR)).rejects.toThrow(
			ForbiddenError,
		);
	});
});

describe(releaseDateRuleMailResult, () => {
	it('releases a stopped mail once and then says it is not stopped', async () => {
		const c = await yearClub();
		const input = { contactId: c.memberId, occasionId: c.occasion.id, year: 2027 };
		await stopDateRuleMailResult(c.db, c.sender, input, END_OF_YEAR);

		await expect(
			releaseDateRuleMailResult(c.db, c.sender, input, END_OF_YEAR),
		).resolves.toStrictEqual({ ok: true });
		await expect(
			releaseDateRuleMailResult(c.db, c.sender, input, END_OF_YEAR),
		).resolves.toStrictEqual({ failure: 'notStopped', ok: false });
	});

	it('refuses a year out of reach as not due and keeps a missing right an error', async () => {
		const c = await yearClub();
		const far = { contactId: c.memberId, occasionId: c.occasion.id, year: 2030 };

		await expect(
			releaseDateRuleMailResult(c.db, c.sender, far, END_OF_YEAR),
		).resolves.toStrictEqual(NOT_DUE);

		const input = { contactId: c.memberId, occasionId: c.occasion.id, year: 2027 };

		await expect(releaseDateRuleMailResult(c.db, c.reader, input, END_OF_YEAR)).rejects.toThrow(
			ForbiddenError,
		);
	});
});
