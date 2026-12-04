import { asc, eq, inArray } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { setFieldAreas } from '@/server/contacts/settings';
import type { Db } from '@/server/db/client';
import {
	auditLog,
	contactBounces,
	contactOptOuts,
	contacts,
	contactSuppressions,
	dateRuleDays,
	dateRuleMails,
	occasions,
	outboxEntries,
	waveContacts,
	waves,
} from '@/server/db/schema';
import { getOccasion } from '@/server/occasions/occasions';
import { insertOccasion } from '@/server/occasions/testing';
import { quotaToday } from '@/server/sending/quota';
import { testEnv } from '@/server/sending/testing';
import type { TickContext } from '@/server/tick/tick';
import { occasionValuesOfEntry } from '@/server/waves/preparer';

import { createDateRulesStep, dateRules, recordMissed, runDay } from './step';
import { dateRuleOccasion, insertMember, setUpDateRuleClub } from './testing';

/** The day the tests' birthdays fall on, a Thursday. */
const DAY = '2026-03-12';
/** 40 years before `DAY`: the rule (from 30, every 10 years) names it. */
const BORN = '1986-03-12';
/** 00:20 on `DAY` in Berlin: the first run after midnight. */
const NIGHT = new Date('2026-03-11T23:20:00.000Z');
/** 01:00 on `DAY` in Berlin. */
const ONE_AT_NIGHT = new Date('2026-03-12T00:00:00.000Z');
/** 10:00 on `DAY` in Berlin, after the occasion's time (08:00). */
const MORNING = new Date('2026-03-12T09:00:00.000Z');
/** 10:15 on `DAY` in Berlin. */
const LATER = new Date('2026-03-12T09:15:00.000Z');
/** 08:00 on `DAY` in Berlin: the occasion's time. */
const AT_EIGHT = new Date('2026-03-12T07:00:00.000Z');
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** The origin of the app in the test environment, which the step hands to `runDay`. */
const ORIGIN = testEnv().appUrl.origin;

/** What a test compares after runs: the mails, the logbook and the days of an occasion. */
interface OccasionState {
	readonly mails: readonly string[];
	readonly logbook: readonly string[];
	readonly days: readonly string[];
}

/**
 * A tick's context at an instant, with an hour of budget.
 *
 * @param db The database.
 * @param now The instant.
 * @param deadline The end of the budget; an hour after `now` by default.
 * @returns The context.
 */
function contextAt(db: Db, now: Date, deadline: number = now.getTime() + HOUR_MS): TickContext {
	return { db, deadline, env: testEnv(), now: () => now, storage: null, subrequests: null };
}

/**
 * Runs the step at an instant: the clock of the step stands still there.
 *
 * @param db The database.
 * @param now The instant.
 * @returns What the step reports.
 */
async function runAt(db: Db, now: Date): Promise<{ moreWork: boolean }> {
	return createDateRulesStep({ now: () => now }).run(contextAt(db, now));
}

/**
 * A clock that is on time for its first reads and late from then on.
 *
 * @param onTime How many reads are on time.
 * @param early The instant of those reads.
 * @param late The instant of the later reads.
 * @returns The clock.
 */
function clockLateAfter(onTime: number, early: Date, late: Date): () => Date {
	let reads = 0;
	return () => {
		reads += 1;
		return reads <= onTime ? early : late;
	};
}

/**
 * The database, whose first transaction fails before it begins.
 *
 * @param db The database.
 * @param error What the transaction throws.
 * @returns The database with the failing first transaction.
 */
function failingFirstTransaction(
	db: Db,
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the error is thrown as it is
	error: Error = new Error('The database went away.'),
): Db {
	let failed = false;
	return new Proxy(db, {
		get(target, property, receiver): unknown {
			if (property === 'transaction' && !failed) {
				failed = true;
				return async (): Promise<never> => {
					await Promise.resolve();
					throw error;
				};
			}
			return Reflect.get(target, property, receiver) as unknown;
		},
	});
}

/**
 * The only row of a list.
 *
 * @param rows The rows.
 * @returns The row.
 * @throws {Error} When there is not exactly one.
 */
function only<T>(rows: readonly T[]): T {
	const [row] = rows;
	if (row === undefined || rows.length !== 1) throw new Error(`Expected one row: ${rows.length}`);
	return row;
}

/**
 * The mails of an occasion's waves: day, contact key, status and when it may go.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @returns One line per entry, by day, wave and key.
 */
async function mailsOf(db: Db, occasionId: string): Promise<string[]> {
	const rows = await db
		.select({
			day: waves.occasionDay,
			key: waveContacts.contactKey,
			notBefore: outboxEntries.notBefore,
			status: outboxEntries.status,
		})
		.from(outboxEntries)
		.innerJoin(waves, eq(waves.id, outboxEntries.waveId))
		.innerJoin(waveContacts, eq(waveContacts.entryId, outboxEntries.id))
		.where(eq(waves.occasionId, occasionId))
		.orderBy(asc(waves.occasionDay), asc(waves.createdAt), asc(waveContacts.contactKey));
	return rows.map(
		({ day, key, notBefore, status }) => `${day} ${key} ${status} ${notBefore.toISOString()}`,
	);
}

/**
 * The waves of an occasion: their day and their number of entries.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @returns One line per wave, by day and time.
 */
async function wavesOf(db: Db, occasionId: string): Promise<string[]> {
	const rows = await db
		.select({ day: waves.occasionDay, id: waves.id })
		.from(waves)
		.where(eq(waves.occasionId, occasionId))
		.orderBy(asc(waves.occasionDay), asc(waves.createdAt));
	const ids = rows.map(({ id }) => id);
	const entries = await db
		.select({ waveId: outboxEntries.waveId })
		.from(outboxEntries)
		.where(inArray(outboxEntries.waveId, ids));
	return rows.map(
		({ day, id }) => `${day} ${entries.filter(({ waveId }) => waveId === id).length}`,
	);
}

/**
 * What became of an occasion's members and days.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @returns The mails (as `mailsOf`), the logbook rows (day, year, key, state, years, reason,
 *   whether an entry is linked) and the days (day, status, problem).
 */
async function stateOf(db: Db, occasionId: string): Promise<OccasionState> {
	const logbook = await db
		.select()
		.from(dateRuleMails)
		.where(eq(dateRuleMails.occasionId, occasionId))
		.orderBy(asc(dateRuleMails.occasionDate), asc(dateRuleMails.contactKey));
	const days = await db
		.select()
		.from(dateRuleDays)
		.where(eq(dateRuleDays.occasionId, occasionId))
		.orderBy(asc(dateRuleDays.day));
	return {
		days: days.map(({ day, problem, status }) => [day, status, problem ?? '-'].join(' ')),
		logbook: logbook.map(({ contactKey, entryId, occasionDate, reason, state, year, years }) =>
			[
				occasionDate,
				year,
				contactKey,
				state,
				years,
				reason ?? '-',
				entryId === null ? '-' : 'entry',
			]
				.map(String)
				.join(' '),
		),
		mails: await mailsOf(db, occasionId),
	};
}

/**
 * The days of an occasion with their warning: day, status, problem and whether a warning named it.
 *
 * @param db The database.
 * @param occasionId The occasion.
 * @returns One line per day, in order.
 */
async function warningsOf(db: Db, occasionId: string): Promise<string[]> {
	const days = await db
		.select()
		.from(dateRuleDays)
		.where(eq(dateRuleDays.occasionId, occasionId))
		.orderBy(asc(dateRuleDays.day));
	return days.map(({ day, problem, status, warnedAt }) =>
		[day, status, problem ?? '-', warnedAt === null ? '-' : 'warned'].join(' '),
	);
}

describe('the date rules step', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("makes the wave of the day with the first run after midnight, to go at the occasion's time", async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-11' });
		const id = await insertMember(c.db, '1', { birthDate: BORN });

		await expect(runAt(c.db, NIGHT)).resolves.toStrictEqual({ moreWork: false });

		const wave = only(await c.db.select().from(waves));

		expect(wave).toMatchObject({
			areaId: c.membersAreaId,
			createdByUserId: null,
			kind: 'personal',
			notBefore: AT_EIGHT,
			occasionDay: DAY,
			occasionId: c.occasion.id,
			senderId: c.occasion.senderId,
			templateId: c.occasion.templateId,
			templateVersion: 1,
			unsubscribe: false,
		});

		const entry = only(await c.db.select().from(outboxEntries));

		expect(entry).toMatchObject({
			notBefore: AT_EIGHT,
			priority: 'personal',
			senderId: c.occasion.senderId,
			source: 'wave',
			sourceId: wave.id,
			status: 'planned',
			waveId: wave.id,
		});
		expect(only(await c.db.select().from(dateRuleMails))).toMatchObject({
			contactId: id,
			contactKey: 'nr:1',
			entryId: entry.id,
			occasionDate: DAY,
			occasionId: c.occasion.id,
			reason: null,
			state: 'mail',
			year: 2026,
			years: 40,
		});

		const logged = await c.db
			.select({ actor: auditLog.actorUserId, details: auditLog.details, target: auditLog.target })
			.from(auditLog)
			.where(eq(auditLog.action, 'wave.created'));
		const { reserved } = await quotaToday(c.db, `sender:${c.occasion.senderId}`, NIGHT);
		const { days } = await stateOf(c.db, c.occasion.id);

		expect({ days, logged, reserved }).toStrictEqual({
			days: ['2026-03-11 done -', `${DAY} done -`],
			logged: [
				{
					actor: null,
					details: { mails: 1, occasionId: c.occasion.id },
					target: `wave:${wave.id}`,
				},
			],
			reserved: 1,
		});
	});

	it('adds only the members an import brings that day and nothing for a day that is done', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-11' });
		await insertMember(c.db, '1', { birthDate: BORN });
		await runAt(c.db, NIGHT);
		await runAt(c.db, MORNING);

		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual([`${DAY} 1`]);

		await insertMember(c.db, '2', { birthDate: '1976-03-12' });
		await runAt(c.db, LATER);
		await insertMember(c.db, '3', { birthDate: '1996-03-12' });
		await runAt(c.db, new Date(NIGHT.getTime() + DAY_MS));

		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual([`${DAY} 1`, `${DAY} 1`]);

		const { logbook, mails } = await stateOf(c.db, c.occasion.id);

		expect({ logbook, mails }).toStrictEqual({
			logbook: [`${DAY} 2026 nr:1 mail 40 - entry`, `${DAY} 2026 nr:2 mail 50 - entry`],
			mails: [
				`${DAY} nr:1 planned ${AT_EIGHT.toISOString()}`,
				`${DAY} nr:2 planned ${LATER.toISOString()}`,
			],
		});
	});

	it('sends no second mail in a year after the birth date was corrected', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-11' });
		const id = await insertMember(c.db, '1', { birthDate: BORN });
		await runAt(c.db, NIGHT);
		await c.db.update(contacts).set({ birthDate: '1986-03-14' }).where(eq(contacts.id, id));
		await runAt(c.db, new Date(NIGHT.getTime() + 2 * DAY_MS));

		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: ['2026-03-11 done -', `${DAY} done -`, '2026-03-13 done -', '2026-03-14 done -'],
			logbook: [`${DAY} 2026 nr:1 mail 40 - entry`],
			mails: [`${DAY} nr:1 planned ${AT_EIGHT.toISOString()}`],
		});
	});

	it('keeps members without a usable address in the logbook and leaves out who may get no mail', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		await insertMember(c.db, '1', { birthDate: BORN, email: null });
		await insertMember(c.db, '2', { birthDate: BORN });
		await c.db.insert(contactBounces).values({
			contactKey: 'nr:2',
			email: 'mitglied-2@example.org',
			kind: 'member',
			source: 'graph',
		});
		await insertMember(c.db, '3', { birthDate: BORN });
		await c.db.insert(contactSuppressions).values({ contactKey: 'nr:3', kind: 'member' });
		await insertMember(c.db, '4', { birthDate: BORN, exitDate: '2026-03-01' });
		await insertMember(c.db, '5', { birthDate: BORN });
		await c.db.insert(contactOptOuts).values({
			contactKey: 'nr:5',
			kind: 'member',
			occasionId: c.occasion.id,
			scope: 'occasion',
		});
		await insertMember(c.db, '6', { birthDate: BORN });
		await c.db.insert(contactOptOuts).values({
			areaId: c.membersAreaId,
			contactKey: 'nr:6',
			kind: 'member',
			scope: 'area',
		});
		await insertMember(c.db, '7', { birthDate: BORN, email: null, exitDate: '2026-03-01' });
		await runAt(c.db, NIGHT);

		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual([]);

		await insertMember(c.db, '8', { birthDate: BORN });
		await runAt(c.db, MORNING);

		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: [`${DAY} done -`],
			logbook: [
				`${DAY} 2026 nr:1 noAddress 40 noEmail -`,
				`${DAY} 2026 nr:2 noAddress 40 invalidEmail -`,
				`${DAY} 2026 nr:8 mail 40 - entry`,
			],
			mails: [`${DAY} nr:8 planned ${MORNING.toISOString()}`],
		});
	});

	it('blocks every due day while the field is hidden and turns the ones that leave the window into missed days', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-09' });
		await insertMember(c.db, '1', { birthDate: BORN });
		await insertMember(c.db, '2', { birthDate: '1986-03-16' });
		const field = { fieldKey: 'birthDate', kind: 'member' } as const;
		await setFieldAreas(c.db, c.admin, { ...field, areaIds: [c.partnersAreaId] });

		await expect(runAt(c.db, NIGHT)).resolves.toStrictEqual({ moreWork: false });

		await c.db.update(dateRuleDays).set({ warnedAt: NIGHT });
		await runAt(c.db, MORNING);

		await expect(warningsOf(c.db, c.occasion.id)).resolves.toStrictEqual([
			'2026-03-09 blocked field warned',
			'2026-03-10 blocked field warned',
			'2026-03-11 blocked field warned',
			`${DAY} blocked field warned`,
		]);

		// Four days later the field is still hidden: the first four days left the catch-up window.
		await runAt(c.db, new Date(NIGHT.getTime() + 4 * DAY_MS));

		await expect(warningsOf(c.db, c.occasion.id)).resolves.toStrictEqual([
			'2026-03-09 missed field -',
			'2026-03-10 missed field -',
			'2026-03-11 missed field -',
			`${DAY} missed field -`,
			'2026-03-13 blocked field -',
			'2026-03-14 blocked field -',
			'2026-03-15 blocked field -',
			'2026-03-16 blocked field -',
		]);

		await setFieldAreas(c.db, c.admin, { ...field, areaIds: [c.membersAreaId] });
		const fixed = new Date(MORNING.getTime() + 4 * DAY_MS);
		await runAt(c.db, fixed);
		const { days, mails } = await stateOf(c.db, c.occasion.id);

		expect({ days: days.slice(4), mails }).toStrictEqual({
			days: ['2026-03-13 done -', '2026-03-14 done -', '2026-03-15 done -', '2026-03-16 done -'],
			mails: [`2026-03-16 nr:2 planned ${fixed.toISOString()}`],
		});
	});

	it('turns a blocked day that left the window into a missed one, keeping its problem and clearing its warning', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-04' });
		await c.db.insert(dateRuleDays).values({
			day: '2026-03-05',
			occasionId: c.occasion.id,
			problem: 'compile',
			status: 'blocked',
			warnedAt: NIGHT,
		});
		await runAt(c.db, MORNING);

		await expect(warningsOf(c.db, c.occasion.id)).resolves.toStrictEqual([
			'2026-03-04 missed - -',
			'2026-03-05 missed compile -',
			'2026-03-06 missed - -',
			'2026-03-07 missed - -',
			'2026-03-08 missed - -',
			'2026-03-09 done - -',
			'2026-03-10 done - -',
			'2026-03-11 done - -',
			`${DAY} done - -`,
		]);
	});

	it('gives a member who gets an address the same day the mail of its row for „bitte anders gratulieren“, clearing its warning (ruling R26)', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		const id = await insertMember(c.db, '1', { birthDate: BORN, email: null });
		await runAt(c.db, ONE_AT_NIGHT);
		const reportedAt = new Date('2026-03-12T05:00:00.000Z');
		await c.db.update(dateRuleMails).set({ reportedAt });
		await c.db.update(contacts).set({ email: 'mitglied-1@example.org' }).where(eq(contacts.id, id));
		await runAt(c.db, MORNING);
		await runAt(c.db, LATER);

		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: [`${DAY} done -`],
			logbook: [`${DAY} 2026 nr:1 mail 40 - entry`],
			mails: [`${DAY} nr:1 planned ${MORNING.toISOString()}`],
		});
		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual([`${DAY} 1`]);

		const row = only(await c.db.select().from(dateRuleMails));

		// A warning named the case without address; the mail's own end is a new case.
		expect(row).toMatchObject({ reason: null, reportedAt: null, state: 'mail' });
	});

	it('gives no mail for a row for „bitte anders gratulieren“ of an earlier day', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-11' });
		const id = await insertMember(c.db, '1', { birthDate: '1986-03-11', email: null });
		await runAt(c.db, new Date(NIGHT.getTime() - DAY_MS));
		const corrected = { birthDate: BORN, email: 'mitglied-1@example.org' };
		await c.db.update(contacts).set(corrected).where(eq(contacts.id, id));
		await runAt(c.db, MORNING);
		const ctx = { appOrigin: ORIGIN, now: MORNING };
		await c.db.update(contacts).set({ birthDate: '1986-03-11' }).where(eq(contacts.id, id));

		// A past day is never evaluated again, not even when a run is asked for it.
		await expect(runDay(c.db, c.occasion, '2026-03-11', ctx)).resolves.toBe('done');
		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: ['2026-03-11 done -', `${DAY} done -`],
			logbook: ['2026-03-11 2026 nr:1 noAddress 40 noEmail -'],
			mails: [],
		});
	});

	it('never turns a stopped row or a mail row into a further mail', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		const stopped = await insertMember(c.db, '1', { birthDate: BORN });
		const mailed = await insertMember(c.db, '2', { birthDate: BORN });
		const row = { occasionDate: DAY, occasionId: c.occasion.id, year: 2026, years: 40 };
		await c.db.insert(dateRuleMails).values([
			{ ...row, contactId: stopped, contactKey: 'nr:1', state: 'stopped' },
			{ ...row, contactId: mailed, contactKey: 'nr:2', state: 'mail' },
		]);
		await runAt(c.db, MORNING);

		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: [`${DAY} done -`],
			logbook: [`${DAY} 2026 nr:1 stopped 40 - -`, `${DAY} 2026 nr:2 mail 40 - -`],
			mails: [],
		});
	});

	it('does nothing for an occasion that is switched off or archived', async () => {
		const c = await setUpDateRuleClub({ activeSince: null });
		await insertMember(c.db, '1', { birthDate: BORN });
		const archived = await dateRuleOccasion(c, 'Archiviert');
		await c.db.update(occasions).set({ archivedAt: NIGHT }).where(eq(occasions.id, archived.id));

		await expect(runAt(c.db, MORNING)).resolves.toStrictEqual({ moreWork: false });

		const written = {
			days: await c.db.select().from(dateRuleDays),
			logbook: await c.db.select().from(dateRuleMails),
			waves: await c.db.select().from(waves),
		};

		expect(written).toStrictEqual({ days: [], logbook: [], waves: [] });
	});

	it('sends the mails of the day it was switched on at once, and none of the days before', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		await insertMember(c.db, '1', { birthDate: BORN });
		await insertMember(c.db, '2', { birthDate: '1986-03-11' });
		await runAt(c.db, LATER);

		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: [`${DAY} done -`],
			logbook: [`${DAY} 2026 nr:1 mail 40 - entry`],
			mails: [`${DAY} nr:1 planned ${LATER.toISOString()}`],
		});
	});

	it('catches up three days, records the older ones as missed and sends the caught-up mails at once', async () => {
		const c = await setUpDateRuleClub();
		await c.db
			.insert(dateRuleDays)
			.values({ day: '2026-03-05', occasionId: c.occasion.id, status: 'done' });
		for (const day of ['07', '09', '10', '11', '12']) {
			// oxlint-disable-next-line no-await-in-loop -- one member after another
			await insertMember(c.db, day, { birthDate: `1986-03-${day}` });
		}
		await runAt(c.db, MORNING);
		const now = MORNING.toISOString();

		await expect(wavesOf(c.db, c.occasion.id)).resolves.toHaveLength(4);

		const { days, mails } = await stateOf(c.db, c.occasion.id);

		expect({ days, mails }).toStrictEqual({
			days: [
				'2026-03-05 done -',
				'2026-03-06 missed -',
				'2026-03-07 missed -',
				'2026-03-08 missed -',
				'2026-03-09 done -',
				'2026-03-10 done -',
				'2026-03-11 done -',
				'2026-03-12 done -',
			],
			mails: [
				`2026-03-09 nr:09 planned ${now}`,
				`2026-03-10 nr:10 planned ${now}`,
				`2026-03-11 nr:11 planned ${now}`,
				`2026-03-12 nr:12 planned ${now}`,
			],
		});
	});

	it('stops at the deadline between two days and leaves no day half made', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-03-11' });
		await insertMember(c.db, '1', { birthDate: '1986-03-11' });
		await insertMember(c.db, '2', { birthDate: BORN });
		const deadline = MORNING.getTime() + HOUR_MS;
		const late = new Date(deadline);
		// The step reads the clock before the occasion and before each day: the second day is late.
		const step = createDateRulesStep({ now: clockLateAfter(2, MORNING, late) });

		await expect(step.run(contextAt(c.db, MORNING, deadline))).resolves.toStrictEqual({
			moreWork: true,
		});
		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: ['2026-03-11 done -'],
			logbook: ['2026-03-11 2026 nr:1 mail 40 - entry'],
			mails: [`2026-03-11 nr:1 planned ${MORNING.toISOString()}`],
		});

		const overdue = createDateRulesStep({ now: () => late });

		await expect(overdue.run(contextAt(c.db, late, deadline))).resolves.toStrictEqual({
			moreWork: true,
		});
		await expect(runAt(c.db, LATER)).resolves.toStrictEqual({ moreWork: false });
		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual(['2026-03-11 1', `${DAY} 1`]);
	});

	it('makes one wave per occasion of the day and goes on when one occasion fails', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		const jubilees = await dateRuleOccasion(c, 'Jubiläen', {
			activeSince: DAY,
			rule: { field: 'entryDate', start: null, step: null, values: [25] },
		});
		await insertMember(c.db, '1', { birthDate: BORN, entryDate: '2001-03-12' });

		// The first transaction, that of the birthdays (by name the first), fails.
		await expect(runAt(failingFirstTransaction(c.db), NIGHT)).rejects.toThrow(AggregateError);
		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual([]);
		await expect(wavesOf(c.db, jubilees.id)).resolves.toStrictEqual([`${DAY} 1`]);

		await runAt(c.db, NIGHT);
		const made = {
			birthdays: await wavesOf(c.db, c.occasion.id),
			jubilees: await wavesOf(c.db, jubilees.id),
		};

		expect(made).toStrictEqual({ birthdays: [`${DAY} 1`], jubilees: [`${DAY} 1`] });
	});

	it('logs the code of a failing occasion with its id, never names or dates', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		await insertMember(c.db, '1', { birthDate: BORN });
		const errors = vi.spyOn(console, 'error').mockReturnValue();
		const failure = Object.assign(new Error('A check failed for Anna on 1986-03-12.'), {
			cause: Object.assign(new Error('violates the check'), { code: '23514' }),
		});

		await expect(runAt(failingFirstTransaction(c.db, failure), NIGHT)).rejects.toThrow(
			AggregateError,
		);
		expect(errors.mock.calls).toStrictEqual([
			['date rule failed', c.occasion.id, 'Error (cause: 23514)'],
		]);
	});

	// Regression test for the plan's Review Focus 1: it passed when it was written.
	it('catches a 31 December birthday up in January with the old year in the logbook and the mail', async () => {
		const c = await setUpDateRuleClub({ activeSince: '2026-12-30' });
		await insertMember(c.db, '1', { birthDate: '1986-12-31' });
		await runAt(c.db, new Date('2027-01-02T09:00:00.000Z'));
		const { days, logbook, mails } = await stateOf(c.db, c.occasion.id);

		expect({ days, logbook, mails }).toStrictEqual({
			days: ['2026-12-30 done -', '2026-12-31 done -', '2027-01-01 done -', '2027-01-02 done -'],
			logbook: ['2026-12-31 2026 nr:1 mail 40 - entry'],
			mails: ['2026-12-31 nr:1 planned 2027-01-02T09:00:00.000Z'],
		});

		const entry = only(await c.db.select({ id: outboxEntries.id }).from(outboxEntries));

		await expect(occasionValuesOfEntry(c.db, entry.id)).resolves.toStrictEqual(
			new Map([
				['occasion.years', '40'],
				['occasion.date', '31. Dezember 2026'],
			]),
		);
	});

	// Regression test for the plan's Review Focus 1: it passed when it was written.
	it('sends a 29 February birthday on 28 February of a common year and not again on 1 March', async () => {
		const c = await setUpDateRuleClub();
		await insertMember(c.db, '1', { birthDate: '1976-02-29' });
		await runAt(c.db, new Date('2026-02-28T09:00:00.000Z'));
		const first = await stateOf(c.db, c.occasion.id);

		expect(first.logbook).toStrictEqual(['2026-02-28 2026 nr:1 mail 50 - entry']);
		expect(first.mails).toStrictEqual(['2026-02-28 nr:1 planned 2026-02-28T09:00:00.000Z']);

		await runAt(c.db, new Date('2026-03-01T09:00:00.000Z'));
		const second = await stateOf(c.db, c.occasion.id);

		expect({ logbook: second.logbook, mails: second.mails }).toStrictEqual({
			logbook: first.logbook,
			mails: first.mails,
		});
		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual(['2026-02-28 1']);
	});

	it("is the step of every tick, on the tick's own clock", async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		await insertMember(c.db, '1', { birthDate: BORN });

		expect(dateRules.name).toBe('date-rules');
		await expect(dateRules.run(contextAt(c.db, NIGHT))).resolves.toStrictEqual({ moreWork: false });
		await expect(wavesOf(c.db, c.occasion.id)).resolves.toStrictEqual([`${DAY} 1`]);
	});
});

describe(runDay, () => {
	it('writes nothing when the occasion was switched off, archived or changed since it was read', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		await insertMember(c.db, '1', { birthDate: BORN });
		const ctx = { appOrigin: ORIGIN, now: NIGHT };
		const where = eq(occasions.id, c.occasion.id);
		await c.db.update(occasions).set({ activeSince: null }).where(where);

		await expect(runDay(c.db, c.occasion, DAY, ctx)).resolves.toBe('skipped');

		await c.db.update(occasions).set({ activeSince: DAY, archivedAt: NIGHT }).where(where);

		await expect(runDay(c.db, c.occasion, DAY, ctx)).resolves.toBe('skipped');

		const changed = { archivedAt: null, version: c.occasion.version + 1 };
		await c.db.update(occasions).set(changed).where(where);

		await expect(runDay(c.db, c.occasion, DAY, ctx)).resolves.toBe('skipped');

		// Nor is a day blocked for an occasion that changed.
		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});

		await expect(runDay(c.db, c.occasion, DAY, ctx)).resolves.toBe('skipped');
		await expect(stateOf(c.db, c.occasion.id)).resolves.toStrictEqual({
			days: [],
			logbook: [],
			mails: [],
		});
	});

	it('runs a day as the step does and says whether it is done or blocked', async () => {
		const c = await setUpDateRuleClub({ activeSince: DAY });
		await insertMember(c.db, '1', { birthDate: BORN });
		const ctx = { appOrigin: ORIGIN, now: NIGHT };

		await expect(runDay(c.db, c.occasion, DAY, ctx)).resolves.toBe('done');

		await setFieldAreas(c.db, c.admin, {
			areaIds: [c.partnersAreaId],
			fieldKey: 'birthDate',
			kind: 'member',
		});

		await expect(runDay(c.db, c.occasion, DAY, ctx)).resolves.toBe('blocked');
		await expect(c.db.select().from(dateRuleDays)).resolves.toStrictEqual([
			expect.objectContaining({ problem: 'field', status: 'blocked', updatedAt: NIGHT }),
		]);
		await expect(mailsOf(c.db, c.occasion.id)).resolves.toStrictEqual([
			`${DAY} nr:1 planned ${AT_EIGHT.toISOString()}`,
		]);
	});

	it('refuses an occasion without a date rule', async () => {
		const c = await setUpDateRuleClub();
		const id = await insertOccasion(c.db, c.admin, c.membersAreaId, 'Einladungen');
		const manual = await getOccasion(c.db, c.reader, id);
		const ctx = { appOrigin: ORIGIN, now: NIGHT };

		await expect(runDay(c.db, manual, DAY, ctx)).rejects.toThrow(TypeError);
	});
});

describe(recordMissed, () => {
	it('turns only blocked and unrun days into missed ones', async () => {
		const c = await setUpDateRuleClub();
		const occasionId = c.occasion.id;
		const before = new Date('2026-03-06T08:00:00.000Z');
		await c.db.insert(dateRuleDays).values([
			{ day: '2026-03-04', occasionId, status: 'done', updatedAt: before },
			{ day: '2026-03-05', occasionId, status: 'missed', updatedAt: before, warnedAt: before },
			{ day: '2026-03-06', occasionId, problem: 'senderNotReleased', status: 'blocked' },
		]);
		const days = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07'];
		await recordMissed(c.db, { days, now: MORNING, occasionId });
		const rows = await c.db.select().from(dateRuleDays).orderBy(asc(dateRuleDays.day));

		expect(rows).toStrictEqual([
			expect.objectContaining({ problem: null, status: 'done', updatedAt: before, warnedAt: null }),
			expect.objectContaining({
				problem: null,
				status: 'missed',
				updatedAt: before,
				warnedAt: before,
			}),
			expect.objectContaining({
				problem: 'senderNotReleased',
				status: 'missed',
				updatedAt: MORNING,
			}),
			expect.objectContaining({
				problem: null,
				status: 'missed',
				updatedAt: MORNING,
				warnedAt: null,
			}),
		]);
	});
});
