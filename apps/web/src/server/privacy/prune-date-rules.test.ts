import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';

import { createDateRulesStep } from '@/server/date-rules/step';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from '@/server/date-rules/testing';
import type { Db } from '@/server/db/client';
import { contacts, dateRuleDays, dateRuleMails, outboxEntries, waves } from '@/server/db/schema';
import { testEnv } from '@/server/sending/testing';

import { createDateRuleDaysTask, createDateRuleMailsTask } from './prune-date-rules';
import { monthsBefore } from './retention-limits';
import { retentionContext } from './testing';

const NOW = new Date('2027-06-30T12:00:00Z');
const OLD = monthsBefore(NOW, 12);
const RECENT = monthsBefore(NOW, 3);

/**
 * Runs the date rules step at an instant.
 *
 * @param db The database.
 * @param now The instant.
 */
async function runStepAt(db: Db, now: Date): Promise<void> {
	await createDateRulesStep({ now: () => now }).run({
		db,
		deadline: now.getTime() + 3_600_000,
		env: testEnv(),
		now: () => now,
		storage: null,
		subrequests: null,
	});
}

describe('the date rule logbook retention task', () => {
	it('deletes rows with an occasion date more than 366 days and the catch-up window old made before the cutoff and keeps the others', async () => {
		const c = await setUpDateRuleClub();
		const base = {
			contactKey: 'nr:1',
			occasionId: c.occasion.id,
			state: 'stopped',
			years: 40,
		} as const;
		// Today is 2027-06-30: 366 + 3 days back is 2026-06-26, the oldest occasion date that stays.
		await c.db.insert(dateRuleMails).values([
			{ ...base, createdAt: OLD, occasionDate: '2026-06-25', year: 2026 },
			{ ...base, contactKey: 'nr:2', createdAt: OLD, occasionDate: '2026-07-01', year: 2026 },
			{ ...base, contactKey: 'nr:3', createdAt: RECENT, occasionDate: '2026-06-25', year: 2026 },
			{ ...base, contactKey: 'nr:4', createdAt: OLD, occasionDate: '2026-06-26', year: 2026 },
		]);
		const recorded: number[] = [];

		const result = await createDateRuleMailsTask(10).run(
			retentionContext(c.db, {
				record: (n) => {
					recorded.push(n);
				},
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(recorded).toStrictEqual([1]);

		const rest = await c.db
			.select({ key: dateRuleMails.contactKey })
			.from(dateRuleMails)
			.orderBy(asc(dateRuleMails.contactKey));

		expect(rest.map(({ key }) => key)).toStrictEqual(['nr:2', 'nr:3', 'nr:4']);
	});

	it('works in chunks until nothing old is left', async () => {
		const c = await setUpDateRuleClub();
		await c.db.insert(dateRuleMails).values(
			Array.from({ length: 5 }, (_, index) => ({
				contactKey: `nr:${index}`,
				createdAt: OLD,
				occasionDate: '2025-01-01',
				occasionId: c.occasion.id,
				state: 'stopped' as const,
				year: 2025,
				years: 40,
			})),
		);

		await expect(createDateRuleMailsTask(2).run(retentionContext(c.db))).resolves.toStrictEqual({
			done: true,
		});
		await expect(c.db.select().from(dateRuleMails)).resolves.toHaveLength(0);
	});

	it('plans no second mail for a member whose old logbook row the occasion date protects', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-11' });
		await insertMember(c.db, '1', { birthDate: '1986-03-12' });
		await runStepAt(c.db, new Date('2026-03-11T23:20:00.000Z'));
		// Made long before the send log's cutoff: only the occasion date can keep the row now.
		const afterwards = new Date('2026-03-12T07:30:00.000Z');
		await c.db.update(dateRuleMails).set({ createdAt: monthsBefore(afterwards, 12) });

		await createDateRuleMailsTask(10).run(
			retentionContext(c.db, { now: afterwards, today: '2026-03-12' }),
		);
		// Another member of the same day: the step must plan only this one, not member 1 again.
		await insertMember(c.db, '2', { birthDate: '1976-03-12' });
		await runStepAt(c.db, new Date('2026-03-12T09:00:00.000Z'));

		const keys = await c.db.select({ key: dateRuleMails.contactKey }).from(dateRuleMails);

		expect(keys.map(({ key }) => key).toSorted()).toStrictEqual(['nr:1', 'nr:2']);
		await expect(c.db.select().from(outboxEntries)).resolves.toHaveLength(2);
		await expect(
			c.db.select().from(waves).where(eq(waves.occasionId, c.occasion.id)),
		).resolves.toHaveLength(2);
	});

	it('keeps a row of 1 January that a blocked 31 December still needs after the turn of the year', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-01-01' });
		const id = await insertMember(c.db, '1', { birthDate: '1986-01-01' });
		const firstRun = new Date('2025-12-31T23:20:00.000Z');
		await runStepAt(c.db, firstRun);
		// Made long before the send log's cutoff: only the occasion date can keep the row now.
		await c.db.update(dateRuleMails).set({ createdAt: firstRun });
		// The date was wrong: the member's anniversary is 31 December, whose day is still blocked.
		await c.db.update(contacts).set({ birthDate: '1986-12-31' }).where(eq(contacts.id, id));
		await insertMember(c.db, '2', { birthDate: '1976-12-31' });
		await c.db.insert(dateRuleDays).values([
			{ day: '2026-12-30', occasionId: c.occasion.id, status: 'done' },
			{ day: '2026-12-31', occasionId: c.occasion.id, problem: 'compile', status: 'blocked' },
		]);

		await createDateRuleMailsTask(10).run(
			retentionContext(c.db, { now: new Date('2027-01-03T05:00:00.000Z'), today: '2027-01-03' }),
		);
		// The problem is solved the same day: the step catches 31 December up.
		await runStepAt(c.db, new Date('2027-01-03T09:00:00.000Z'));

		const logbook = await c.db
			.select({ day: dateRuleMails.occasionDate, key: dateRuleMails.contactKey })
			.from(dateRuleMails)
			.orderBy(asc(dateRuleMails.contactKey));

		expect(logbook.map(({ day, key }) => `${day} ${key}`)).toStrictEqual([
			'2026-01-01 nr:1',
			'2026-12-31 nr:2',
		]);
		await expect(c.db.select().from(outboxEntries)).resolves.toHaveLength(2);
		await expect(
			c.db
				.select({ status: dateRuleDays.status })
				.from(dateRuleDays)
				.where(eq(dateRuleDays.day, '2026-12-31')),
		).resolves.toStrictEqual([{ status: 'done' }]);
	});
});

describe('the date rule days retention task', () => {
	it('deletes days older than 366 days except the latest of the occasion', async () => {
		const c = await setUpDateRuleClub();
		await c.db.insert(dateRuleDays).values([
			{ day: '2026-06-28', occasionId: c.occasion.id, status: 'done' },
			{ day: '2026-06-29', occasionId: c.occasion.id, status: 'done' },
			{ day: '2026-07-01', occasionId: c.occasion.id, status: 'done' },
		]);
		const recorded: number[] = [];

		const result = await createDateRuleDaysTask(10).run(
			retentionContext(c.db, {
				record: (n) => {
					recorded.push(n);
				},
			}),
		);

		expect(result).toStrictEqual({ done: true });
		expect(recorded).toStrictEqual([1]);

		const rest = await c.db
			.select({ day: dateRuleDays.day })
			.from(dateRuleDays)
			.orderBy(asc(dateRuleDays.day));

		expect(rest.map(({ day }) => day)).toStrictEqual(['2026-06-29', '2026-07-01']);
	});

	it('keeps the latest day of each occasion although it is old', async () => {
		const c = await setUpDateRuleClub();
		const other = await dateRuleOccasion(c, 'Jubiläen');
		await c.db.insert(dateRuleDays).values([
			{ day: '2025-01-01', occasionId: c.occasion.id, status: 'done' },
			{ day: '2025-01-02', occasionId: c.occasion.id, status: 'done' },
			// The only day of the other occasion: a later day of another occasion does not replace it.
			{ day: '2025-01-01', occasionId: other.id, status: 'done' },
		]);

		await expect(createDateRuleDaysTask(1).run(retentionContext(c.db))).resolves.toStrictEqual({
			done: true,
		});

		const rest = await c.db
			.select({ day: dateRuleDays.day, occasionId: dateRuleDays.occasionId })
			.from(dateRuleDays)
			.orderBy(asc(dateRuleDays.day));

		expect(rest).toStrictEqual([
			{ day: '2025-01-01', occasionId: other.id },
			{ day: '2025-01-02', occasionId: c.occasion.id },
		]);
	});
});
