import { like, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Db } from '@/server/db/client';
import { areaMemberships, dateRuleDays, dateRuleMails, systemState } from '@/server/db/schema';
import { CapturingMailer } from '@/server/mail/testing';
import { testEnv } from '@/server/sending/testing';
import { setState } from '@/server/system-state';
import type { TickContext } from '@/server/tick/tick';
import { runTick } from '@/server/tick/tick';
import { insertUser } from '@/server/users/repo';

import type { NoticePart } from './notices';
import { createDateRuleNoticesStep, dateRuleNotices } from './notices';
import { previewMarkerKey } from './preview-marker';
import type { DateRuleClub } from './testing';
import { insertMember, setUpDateRuleClub } from './testing';

/** 08:05 on Sunday, 2026-11-29, in Berlin. */
const SUNDAY = new Date('2026-11-29T07:05:00Z');
const MINUTE_MS = 60_000;

/**
 * The context of a tick at `SUNDAY` with a minute of time budget, on a clock the test moves.
 *
 * @param db The database.
 * @param clock The clock.
 * @returns The context.
 */
function tickOn(db: Db, clock: () => Date): TickContext {
	return {
		db,
		deadline: SUNDAY.getTime() + MINUTE_MS,
		env: testEnv(),
		now: clock,
		storage: null,
		subrequests: null,
	};
}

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

	it('deletes the markers of previews more than eight weeks old after the warnings', async () => {
		const c = await setUpClubWithWeek();
		const old = previewMarkerKey(c.membersAreaId, '2026-09-27');
		await setState(c.db, old, { named: [] });
		await runTick({
			db: c.db,
			env: testEnv(),
			now: () => SUNDAY,
			steps: [createDateRuleNoticesStep({ mailer: () => new CapturingMailer() })],
			storage: null,
		});

		await expect(markerKeys(c.db)).resolves.toStrictEqual([
			previewMarkerKey(c.membersAreaId, '2026-11-29'),
		]);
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

	it('runs the parts one after another and asks for more work when one left some', async () => {
		const c = await setUpClubWithWeek();
		const ran: string[] = [];
		const part =
			(name: string, moreWork: boolean): NoticePart =>
			async () => {
				ran.push(name);
				await Promise.resolve();
				return { moreWork };
			};
		const step = createDateRuleNoticesStep({
			mailer: () => new CapturingMailer(),
			parts: [part('first', true), part('second', false)],
		});

		await expect(step.run(tickOn(c.db, () => SUNDAY))).resolves.toStrictEqual({ moreWork: true });

		const quiet = createDateRuleNoticesStep({
			mailer: () => new CapturingMailer(),
			parts: [part('third', false)],
		});

		await expect(quiet.run(tickOn(c.db, () => SUNDAY))).resolves.toStrictEqual({ moreWork: false });
		expect(ran).toStrictEqual(['first', 'second', 'third']);
	});

	it('checks the deadline between the parts', async () => {
		const c = await setUpClubWithWeek();
		let now = SUNDAY;
		const ran: string[] = [];
		const step = createDateRuleNoticesStep({
			mailer: () => new CapturingMailer(),
			parts: [
				async () => {
					ran.push('slow');
					now = new Date(SUNDAY.getTime() + MINUTE_MS);
					await Promise.resolve();
					return { moreWork: false };
				},
				async () => {
					ran.push('late');
					await Promise.resolve();
					return { moreWork: false };
				},
			],
		});

		await expect(step.run(tickOn(c.db, () => now))).resolves.toStrictEqual({ moreWork: true });
		expect(ran).toStrictEqual(['slow']);
	});

	it('sends the preview, then the warnings about blocked days, missed days and addresses', async () => {
		const c = await setUpClubWithWeek();
		await c.db.insert(dateRuleDays).values([
			{ day: '2026-11-20', occasionId: c.occasion.id, status: 'missed' },
			{ day: '2026-11-28', occasionId: c.occasion.id, problem: 'compile', status: 'blocked' },
		]);
		// Anna's day was missed.
		await insertMember(c.db, '3', { birthDate: '1986-11-20', firstName: 'Anna' });
		const dora = await insertMember(c.db, '2', { birthDate: '1986-11-29', email: null });
		await c.db.insert(dateRuleMails).values({
			contactId: dora,
			contactKey: 'nr:2',
			occasionDate: '2026-11-29',
			occasionId: c.occasion.id,
			reason: 'noEmail',
			state: 'noAddress',
			year: 2026,
			years: 40,
		});
		const mailer = new CapturingMailer();
		await runTick({
			db: c.db,
			env: testEnv(),
			now: () => SUNDAY,
			steps: [createDateRuleNoticesStep({ mailer: () => mailer })],
			storage: null,
		});

		expect(mailer.sent.map(({ subject, to }) => `${to} ${subject}`)).toStrictEqual([
			'eva@example.org Vorschau: automatische Mails der kommenden Woche in „Mitglieder“',
			'eva@example.org Der Anlass „Geburtstage“ konnte nicht verschickt werden',
			'eva@example.org Automatische Mails von „Geburtstage“ verpasst',
			'eva@example.org Bitte anders gratulieren: Mitglieder in „Mitglieder“ ohne Mail',
		]);
	});
});
