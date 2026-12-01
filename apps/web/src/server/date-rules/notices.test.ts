import { like, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Db } from '@/server/db/client';
import { areaMemberships, systemState } from '@/server/db/schema';
import { CapturingMailer } from '@/server/mail/testing';
import { testEnv } from '@/server/sending/testing';
import { runTick } from '@/server/tick/tick';
import { insertUser } from '@/server/users/repo';

import { createDateRuleNoticesStep, dateRuleNotices } from './notices';
import { insertMember, setUpDateRuleClub } from './testing';
import type { DateRuleClub } from './testing';

/** 08:05 on Sunday, 2026-11-29, in Berlin. */
const SUNDAY = new Date('2026-11-29T07:05:00Z');

/**
 * A club with one responsible and a birthday in the week after `SUNDAY`.
 *
 * @returns The club.
 */
async function setUpClubWithWeek(): Promise<DateRuleClub> {
	const c = await setUpDateRuleClub();
	const { id } = await insertUser(c.db, {
		email: 'eva@example.org',
		name: 'Eva',
		status: 'active',
	});
	await c.db.insert(areaMemberships).values({ areaId: c.membersAreaId, level: 'send', userId: id });
	await insertMember(c.db, '1', { birthDate: '1986-11-30', firstName: 'Erika' });
	return c;
}

/**
 * The keys of the preview markers.
 *
 * @param db The database.
 * @returns The keys.
 */
async function markerKeys(db: Db): Promise<string[]> {
	const rows = await db
		.select({ key: systemState.key })
		.from(systemState)
		.where(like(systemState.key, 'date_rule_preview:%'));
	return rows.map(({ key }) => key);
}

describe(createDateRuleNoticesStep, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('is the date-rule-notices step', () => {
		expect(dateRuleNotices.name).toBe('date-rule-notices');
		expect(createDateRuleNoticesStep().name).toBe('date-rule-notices');
	});

	it('sends the Sunday preview as a step of the tick', async () => {
		const c = await setUpClubWithWeek();
		const mailer = new CapturingMailer();
		const report = await runTick({
			db: c.db,
			env: testEnv(),
			now: () => SUNDAY,
			steps: [createDateRuleNoticesStep({ mailer: () => mailer })],
			storage: null,
		});
		expect(report).toMatchObject({ steps: [{ name: 'date-rule-notices', outcome: 'done' }] });
		expect(mailer.sent.map(({ to }) => to)).toStrictEqual(['eva@example.org']);
	});

	it('starts nothing past the deadline and asks for more work', async () => {
		const c = await setUpClubWithWeek();
		const mailer = new CapturingMailer();
		const step = createDateRuleNoticesStep({ mailer: () => mailer });
		const result = await step.run({
			db: c.db,
			deadline: SUNDAY.getTime(),
			env: testEnv(),
			now: () => SUNDAY,
			storage: null,
			subrequests: null,
		});
		expect(result).toStrictEqual({ moreWork: true });
		expect(mailer.sent).toStrictEqual([]);
		await expect(markerKeys(c.db)).resolves.toStrictEqual([]);
	});

	it('reports a part that failed as an error of the step', async () => {
		const c = await setUpClubWithWeek();
		const errors = vi.spyOn(console, 'error').mockReturnValue();
		const breaking = new CapturingMailer();
		breaking.send = async () => {
			await c.db.execute(sql`alter table audit_log rename to audit_log_gone`);
		};
		const report = await runTick({
			db: c.db,
			env: testEnv(),
			now: () => SUNDAY,
			steps: [createDateRuleNoticesStep({ mailer: () => breaking })],
			storage: null,
		});
		await c.db.execute(sql`alter table audit_log_gone rename to audit_log`);
		expect(report).toMatchObject({ steps: [{ name: 'date-rule-notices', outcome: 'error' }] });
		await expect(markerKeys(c.db)).resolves.toStrictEqual([]);
		expect(errors.mock.calls.map((call: readonly unknown[]) => call[0])).toStrictEqual([
			'date rule preview failed',
			'date rule notice failed',
			'tick step failed',
		]);
		expect(JSON.stringify(errors.mock.calls)).not.toContain('@');
	});
});
