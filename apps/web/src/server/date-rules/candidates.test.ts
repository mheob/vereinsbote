import { describe, expect, it } from 'vite-plus/test';

import { insertContact } from '@/server/contacts/testing';
import { contactBounces, contactOptOuts, contactSuppressions } from '@/server/db/schema';
import { getOccasion } from '@/server/occasions/occasions';
import { insertOccasion } from '@/server/occasions/testing';
import type { ExclusionReason } from '@/server/waves/recipients';

import { membersOn } from './candidates';
import type { Candidate } from './candidates';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from './testing';
import type { DateRuleClub } from './testing';

/** The day of the tests: 40 years after 1986-03-12. */
const DAY = '2026-03-12';
/** Born 40 years before `DAY`: the rule (from 30, every 10 years) names it. */
const BORN = '1986-03-12';

/**
 * The candidates as the tests compare them: the contact, the years and the decision.
 *
 * @param candidates What `membersOn` gave.
 * @returns One line per candidate, by member number.
 */
function summary(
	candidates: readonly Candidate[],
): { decision: string; member: string | null; reason: string | null; years: number }[] {
	return candidates
		.map(({ decision, reason, row, years }) => ({
			decision,
			member: row.contact.memberNumber,
			reason,
			years,
		}))
		.toSorted((a, b) => Number(a.member) - Number(b.member));
}

/**
 * The member numbers `membersOn` finds on a day.
 *
 * @param c The club.
 * @param day The day.
 * @returns The numbers, sorted.
 */
async function numbersOn(c: DateRuleClub, day: string): Promise<(string | null)[]> {
	return summary(await membersOn(c.db, c.occasion, day)).map(({ member }) => member);
}

/**
 * Gives the member with the number a mark of the reason.
 *
 * @param c The club.
 * @param reason A reason that is a mark (an opt-out, a suppression, a bounce).
 * @param memberNumber The member's number.
 */
async function mark(
	c: DateRuleClub,
	reason: Exclude<ExclusionReason, 'exited' | 'noEmail'>,
	memberNumber: string,
): Promise<void> {
	const contactKey = `nr:${memberNumber}`;
	const kind = 'member';
	const marks: Record<typeof reason, () => Promise<unknown>> = {
		invalidEmail: async () =>
			c.db.insert(contactBounces).values({
				contactKey,
				email: `mitglied-${memberNumber}@example.org`,
				kind,
				source: 'graph',
			}),
		optedOutArea: async () =>
			c.db
				.insert(contactOptOuts)
				.values({ areaId: c.membersAreaId, contactKey, kind, scope: 'area' }),
		optedOutOccasion: async () =>
			c.db
				.insert(contactOptOuts)
				.values({ contactKey, kind, occasionId: c.occasion.id, scope: 'occasion' }),
		suppressed: async () => c.db.insert(contactSuppressions).values({ contactKey, kind }),
	};
	await marks[reason]();
}

describe(membersOn, () => {
	it('finds the members whose anniversary the rule names on the day', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN });
		// 35 years: the rule names 30, 40, 50 …
		await insertMember(c.db, '2', { birthDate: '1991-03-12' });
		await insertMember(c.db, '3', { birthDate: '1986-03-11' });
		await insertMember(c.db, '4');
		await expect(membersOn(c.db, c.occasion, DAY).then(summary)).resolves.toStrictEqual([
			{ decision: 'mail', member: '1', reason: null, years: 40 },
		]);
		await expect(numbersOn(c, '2026-03-13')).resolves.toStrictEqual([]);
		await expect(numbersOn(c, '2036-03-12')).resolves.toStrictEqual(['1']);
	});

	it('hands over the member row with its marks', async () => {
		const c = await setUpDateRuleClub();
		const id = await insertMember(c.db, '1', { birthDate: BORN, firstName: 'Erika' });
		const [candidate] = await membersOn(c.db, c.occasion, DAY);
		expect(candidate?.row).toMatchObject({
			contact: { birthDate: BORN, firstName: 'Erika', id },
			invalidEmail: false,
			optedOutArea: false,
			optedOutOccasion: false,
			suppressed: false,
		});
	});

	it('follows single values and the field of the rule', async () => {
		const c = await setUpDateRuleClub();
		const jubilees = await dateRuleOccasion(c, 'Jubiläen', {
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		await insertMember(c.db, '1', { birthDate: '2001-03-12', entryDate: BORN });
		await insertMember(c.db, '2', { birthDate: BORN, entryDate: '2001-03-12' });
		const found = await membersOn(c.db, jubilees, DAY);
		expect(summary(found)).toStrictEqual([
			{ decision: 'mail', member: '2', reason: null, years: 25 },
		]);
	});

	it('moves a leap day to February 28 in a common year only', async () => {
		const c = await setUpDateRuleClub({ rule: { start: 1, step: 1 } });
		await insertMember(c.db, '1', { birthDate: '2000-02-29' });
		await insertMember(c.db, '2', { birthDate: '2000-02-28' });
		await expect(membersOn(c.db, c.occasion, '2026-02-28').then(summary)).resolves.toStrictEqual([
			{ decision: 'mail', member: '1', reason: null, years: 26 },
			{ decision: 'mail', member: '2', reason: null, years: 26 },
		]);
		await expect(numbersOn(c, '2028-02-28')).resolves.toStrictEqual(['2']);
		await expect(membersOn(c.db, c.occasion, '2028-02-29').then(summary)).resolves.toStrictEqual([
			{ decision: 'mail', member: '1', reason: null, years: 28 },
		]);
		await expect(numbersOn(c, '2026-03-01')).resolves.toStrictEqual([]);
	});

	it('takes no anniversary before the first year', async () => {
		const c = await setUpDateRuleClub({ rule: { start: 1, step: 1 } });
		await insertMember(c.db, '1', { birthDate: DAY });
		await expect(numbersOn(c, DAY)).resolves.toStrictEqual([]);
		await expect(numbersOn(c, '2027-03-12')).resolves.toStrictEqual(['1']);
	});

	it('finds only the members of the group of the occasion, never a partner', async () => {
		const c = await setUpDateRuleClub();
		const football = await dateRuleOccasion(c, 'Geburtstage Fußball', {
			rule: { group: 'Fußball' },
		});
		await insertMember(c.db, '1', { birthDate: BORN, groups: ['Tennis', 'Fußball'] });
		await insertMember(c.db, '2', { birthDate: BORN, groups: ['Tennis'] });
		await insertMember(c.db, '3', { birthDate: BORN });
		await insertContact(c.db, { birthDate: BORN, kind: 'partner' });
		await expect(
			membersOn(c.db, football, DAY).then((found) => summary(found).map(({ member }) => member)),
		).resolves.toStrictEqual(['1']);
		await expect(numbersOn(c, DAY)).resolves.toStrictEqual(['1', '2', '3']);
	});

	it.each([
		['no address', 'noEmail', { email: null }],
		['an empty address', 'noEmail', { email: '' }],
	] as const)('decides noAddress for a member with %s', async (_case, reason, values) => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN, ...values });
		await expect(membersOn(c.db, c.occasion, DAY).then(summary)).resolves.toStrictEqual([
			{ decision: 'noAddress', member: '1', reason, years: 40 },
		]);
	});

	it('decides noAddress for a member whose current address is marked invalid', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN });
		await mark(c, 'invalidEmail', '1');
		// The mark of an earlier address does not count.
		await insertMember(c.db, '2', { birthDate: BORN, email: 'neu-2@example.org' });
		await mark(c, 'invalidEmail', '2');
		await expect(membersOn(c.db, c.occasion, DAY).then(summary)).resolves.toStrictEqual([
			{ decision: 'noAddress', member: '1', reason: 'invalidEmail', years: 40 },
			{ decision: 'mail', member: '2', reason: null, years: 40 },
		]);
	});

	it.each(['suppressed', 'optedOutOccasion', 'optedOutArea'] as const)(
		'excludes a member who is %s',
		async (reason) => {
			const c = await setUpDateRuleClub();
			await insertMember(c.db, '1', { birthDate: BORN });
			await mark(c, reason, '1');
			await expect(membersOn(c.db, c.occasion, DAY).then(summary)).resolves.toStrictEqual([
				{ decision: 'excluded', member: '1', reason, years: 40 },
			]);
		},
	);

	it('excludes a member whose exit date is reached on the day', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN, exitDate: DAY });
		await insertMember(c.db, '2', { birthDate: BORN, exitDate: '2026-03-13' });
		await expect(membersOn(c.db, c.occasion, DAY).then(summary)).resolves.toStrictEqual([
			{ decision: 'excluded', member: '1', reason: 'exited', years: 40 },
			{ decision: 'mail', member: '2', reason: null, years: 40 },
		]);
	});

	it('excludes a member who may get no mail anyway before it looks at the address', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: BORN, email: null, exitDate: '2026-01-31' });
		await insertMember(c.db, '2', { birthDate: BORN, email: null });
		await mark(c, 'optedOutOccasion', '2');
		await insertMember(c.db, '3', { birthDate: BORN });
		await mark(c, 'invalidEmail', '3');
		await mark(c, 'optedOutArea', '3');
		await insertMember(c.db, '4', { birthDate: BORN, email: null });
		await mark(c, 'suppressed', '4');
		await expect(membersOn(c.db, c.occasion, DAY).then(summary)).resolves.toStrictEqual([
			{ decision: 'excluded', member: '1', reason: 'exited', years: 40 },
			{ decision: 'excluded', member: '2', reason: 'optedOutOccasion', years: 40 },
			{ decision: 'excluded', member: '3', reason: 'optedOutArea', years: 40 },
			{ decision: 'excluded', member: '4', reason: 'suppressed', years: 40 },
		]);
	});

	it('ignores the opt-outs of other occasions and areas', async () => {
		const c = await setUpDateRuleClub();
		const other = await dateRuleOccasion(c, 'Jubiläen', { rule: { field: 'entryDate' } });
		await insertMember(c.db, '1', { birthDate: BORN });
		const contactKey = 'nr:1';
		await c.db.insert(contactOptOuts).values([
			{ contactKey, kind: 'member', occasionId: other.id, scope: 'occasion' },
			{ areaId: c.partnersAreaId, contactKey, kind: 'member', scope: 'area' },
		]);
		await expect(membersOn(c.db, c.occasion, DAY).then(summary)).resolves.toStrictEqual([
			{ decision: 'mail', member: '1', reason: null, years: 40 },
		]);
	});

	it('refuses a manual occasion', async () => {
		const c = await setUpDateRuleClub();
		const manualId = await insertOccasion(c.db, c.admin, c.membersAreaId);
		const manual = await getOccasion(c.db, c.reader, manualId);
		await expect(membersOn(c.db, manual, DAY)).rejects.toThrow(TypeError);
	});
});
